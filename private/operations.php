<?php
declare(strict_types=1);

const EXP_TYPES=['transport','wages','packaging','rent','utilities','other'];
const DELIVERY_STATES=['pending','in_transit','delivered','cancelled'];

function catalog_list(PDO $db,array $query): array {
    return all_rows($db,'SELECT id,name,kind,unit FROM catalog WHERE LOCATE(?,name)>0 ORDER BY name,id',[value_text($query['q']??null,120)]);
}
function save_catalog(PDO $db,array $body,?int $id): array {
    [$kind,$unit]=valid_kind_unit($body['kind']??null,$body['unit']??null);
    $name=value_text($body['name']??null,120,true);
    try {
        transact($db,function() use($db,$id,$name,$kind,$unit) {
            if (!$id) {
                run($db,'INSERT INTO catalog (name,kind,unit) VALUES (?,?,?)',[$name,$kind,$unit]);return;
            }
            $old=one($db,'SELECT * FROM catalog WHERE id=? FOR UPDATE',[$id]);
            if (!$old) faan_fail('Shayga lama helin.','Catalog item not found.',404);
            $same=[$name,$kind,$unit]===[$old['name'],$old['kind'],$old['unit']];
            if (!$same && one($db,'SELECT catalog_id FROM stock_items WHERE catalog_id=?',[$id]))
                faan_fail('Badeecaddan kayd ayaa ku xiran.', 'This item is linked to stock records.',409);
            run($db,'UPDATE catalog SET name=?,kind=?,unit=? WHERE id=?',[$name,$kind,$unit,$id]);
        });
    } catch(Throwable $error) {
        if(is_duplicate($error)) faan_fail('Shaygan hore ayaa loo diiwaangeliyay.','This item is already in the catalog.',409);
        throw $error;
    }
    return ['saved'=>true];
}
function delete_catalog(PDO $db,int $id): array {
    try { run($db,'DELETE FROM catalog WHERE id=?',[$id]); }
    catch(PDOException $error) {
        if((int)($error->errorInfo[1]??0)===1451) faan_fail('Badeecaddan kayd ayaa ku xiran.', 'This item is linked to stock records.',409);
        throw $error;
    }
    return ['removed'=>true];
}
function inventory_view(PDO $db,array $user): array {
    $costs=permitted($user,'finance.manage');
    $products=all_rows($db,'SELECT c.id,c.name,c.unit,s.quantity_milli'.($costs?',s.value_cents':'').
        " FROM catalog c LEFT JOIN stock_items s ON s.catalog_id=c.id WHERE c.kind='product' ORDER BY c.name,c.unit");
    $moves=all_rows($db,'SELECT m.id,m.catalog_id,m.movement,m.quantity_milli,m.occurred_on,m.note,m.invoice_id,m.reverses_movement_id,c.name,c.unit'.
        ($costs?',m.cost_cents':'').' FROM stock_movements m JOIN catalog c ON c.id=m.catalog_id ORDER BY m.id DESC LIMIT 80');
    return ['products'=>$products,'movements'=>$moves];
}
function inventory_move(PDO $db,array $user,array $body): array {
    $key=operation_key($body['request_id']??null);
    $id=positive_id($body['catalog_id']??null);
    $kind=choice($body['movement']??null,['purchase','waste']);
    if (!$id) faan_fail('Dooro badeecad.','Select a product.');
    transact($db,function() use($db,$id,$key,$kind,$body,$user) {
        $item=one($db,"SELECT unit FROM catalog WHERE id=? AND kind='product' FOR UPDATE",[$id]);
        if (!$item) faan_fail('Badeecadda lama helin.','Product not found.',404);
        if (one($db,'SELECT id FROM stock_movements WHERE request_id=?',[$key])) return;
        $quantity=$item['unit']==='kg'?decimal($body['quantity']??null,3,99999999,1):1000*decimal($body['quantity']??null,0,99999,1);
        $note=value_text($body['note']??null,250,$kind==='waste');
        $value=$kind==='purchase'?intdiv($quantity*decimal($body['unit_cost']??null,2,9999999)+500,1000):0;
        if ($kind==='purchase') run($db,'INSERT IGNORE INTO stock_items (catalog_id) VALUES (?)',[$id]);
        write_stock($db,recorded_stock($db,$id),$kind,$quantity,$value,$key,faan_date(),null,$note,$user['username']);
    });
    return ['saved'=>true];
}
function customer_list(PDO $db,array $query): array {
    $search=value_text($query['q']??null,120);
    return all_rows($db,"SELECT * FROM (
        SELECT CONCAT('c',c.id) AS statement_key,c.id,c.name AS customer,c.phone,c.address,COUNT(i.id) AS invoices,
          COALESCE(SUM(i.total_cents),0) AS sales_cents, COALESCE(SUM(i.total_cents-i.paid_cents),0) AS due_cents
        FROM customers c LEFT JOIN invoices i ON i.customer_id=c.id AND i.voided_at IS NULL GROUP BY c.id,c.name,c.phone,c.address
        UNION ALL
        SELECT CONCAT('i',MAX(id)),NULL,MIN(customer),phone,'',COUNT(*),SUM(total_cents),SUM(total_cents-paid_cents)
        FROM invoices WHERE voided_at IS NULL AND customer_id IS NULL GROUP BY LOWER(customer),phone
        ) records WHERE LOCATE(?,customer)>0 OR LOCATE(?,phone)>0 ORDER BY customer,id",[$search,$search]);
}
function save_customer(PDO $db,array $body,?int $id): array {
    $name=value_text($body['name']??null,120,true);$phone=value_text($body['phone']??null,35);$address=value_text($body['address']??null,220);
    try {
        transact($db,function() use($db,$id,$name,$phone,$address) {
            if ($id) {
                if (!one($db,'SELECT id FROM customers WHERE id=? FOR UPDATE',[$id])) faan_fail('Macmiilka lama helin.','Customer not found.',404);
                run($db,'UPDATE customers SET name=?,phone=?,address=? WHERE id=?',[$name,$phone,$address,$id]);
            } else {
                run($db,'INSERT INTO customers(name,phone,address) VALUES (?,?,?)',[$name,$phone,$address]);$id=(int)$db->lastInsertId();
                run($db,'UPDATE invoices SET customer_id=?,revision=revision+1 WHERE customer_id IS NULL AND voided_at IS NULL AND customer=? AND phone=?',
                    [$id,$name,$phone]);
            }
        });
    } catch(Throwable $error) {
        if (is_duplicate($error)) faan_fail('Macmiil leh magacan iyo taleefankan hore ayuu u jiray.', 'This customer already exists.',409);
        throw $error;
    }
    return ['saved'=>true];
}
function statement(PDO $db,string $kind,int $id,array $query): array {
    [$from,$to]=period($query);
    $customer=$kind==='c'?one($db,'SELECT id,name,phone,address FROM customers WHERE id=?',[$id])
        :one($db,"SELECT customer AS name,phone,'' AS address FROM invoices WHERE id=? AND customer_id IS NULL AND voided_at IS NULL",[$id]);
    if(!$customer) faan_fail('Macmiilka lama helin.', 'Customer not found.',404);
    $filter=$kind==='c'?'customer_id=?':'customer_id IS NULL AND customer=? AND phone=?';
    $select=$kind==='c'?[$id]:[$customer['name'],$customer['phone']];
    $cte="WITH matched AS (SELECT id,issue_date,total_cents FROM invoices WHERE voided_at IS NULL AND $filter), events AS (
        SELECT issue_date AS day,id AS invoice_id,id AS event_id,0 AS type,total_cents AS charge,0 AS payment FROM matched
        UNION ALL SELECT p.paid_on,p.invoice_id,p.id,1,0,p.amount_cents FROM payments p JOIN matched m ON m.id=p.invoice_id)";
    $opening=(int)one($db,$cte.' SELECT COALESCE(SUM(charge-payment),0) AS amount FROM events WHERE day<?',[...$select,$from])['amount'];
    $rows=all_rows($db,$cte.' SELECT * FROM events WHERE day BETWEEN ? AND ? ORDER BY day,type,event_id',[...$select,$from,$to]);
    $balance=$opening;$billed=0;$paid=0;
    foreach($rows as &$row){$billed+=(int)$row['charge'];$paid+=(int)$row['payment'];$balance+=(int)$row['charge']-(int)$row['payment'];$row['balance']=$balance;}
    unset($row);
    return ['customer'=>$customer,'from'=>$from,'to'=>$to,'opening'=>$opening,'billed'=>$billed,'paid'=>$paid,'balance'=>$balance,'rows'=>$rows,'business'=>company($db)];
}
function expense_range(PDO $db,array $query): array {
    [$from,$to]=period($query);
    return ['from'=>$from,'to'=>$to,'expenses'=>all_rows($db,'SELECT id,description,category,amount_cents,occurred_on,voided_at,void_reason
        FROM expenses WHERE occurred_on BETWEEN ? AND ? ORDER BY occurred_on DESC,id DESC',[$from,$to]),'business'=>company($db)];
}
function expense_one(PDO $db,int $id): array {
    $row=one($db,'SELECT id,description,category,amount_cents,occurred_on,voided_at,void_reason FROM expenses WHERE id=?',[$id]);
    if (!$row) faan_fail('Kharashka lama helin.', 'Expense not found.',404);
    return ['entry'=>$row,'business'=>company($db)];
}
function save_expense(PDO $db,array $user,array $body): array {
    $date=checked_date($body['occurred_on']??null);
    if ($date>faan_date()) faan_fail('Taariikhda mustaqbalka lama oggola.', 'Future expense dates are unavailable.');
    $key=operation_key($body['request_id']??null);
    try {
        run($db,'INSERT INTO expenses (request_id,description,category,amount_cents,occurred_on,actor) VALUES (?,?,?,?,?,?)',
            [$key,value_text($body['description']??null,250,true),choice($body['category']??null,EXP_TYPES),
            decimal($body['amount']??null,2,99999999,1),$date,$user['username']]);
    } catch(Throwable $error) { if(!is_duplicate($error)) throw $error; }
    return ['saved'=>true];
}
function void_expense(PDO $db,array $user,int $id,array $body): array {
    $changed=run($db,'UPDATE expenses SET voided_at=UTC_TIMESTAMP(),void_reason=?,voided_by=? WHERE id=? AND voided_at IS NULL',
        [value_text($body['reason']??null,250,true),$user['username'],$id])->rowCount();
    if (!$changed) faan_fail('Kharashkan lama heli karo ama waa la buriyay.', 'This expense is unavailable or already void.',409);
    return ['saved'=>true];
}
function get_delivery(PDO $db,int $id): array {
    $invoice=invoice_row($db,$id);active_invoice($invoice);
    $delivery=one($db,'SELECT origin,destination,driver,scheduled_on,status,receiver,notes,completed_at,revision FROM deliveries WHERE invoice_id=?',[$id]);
    if ($delivery && $delivery['completed_at']) $delivery['completed_at']=str_replace(' ','T',$delivery['completed_at']).'Z';
    return ['invoice'=>array_intersect_key($invoice,array_flip(['id','customer','phone'])),'delivery'=>$delivery];
}
function deliveries_list(PDO $db): array {
    return all_rows($db,"SELECT d.invoice_id,d.destination,d.driver,d.scheduled_on,d.status,d.receiver,d.completed_at,i.customer
        FROM deliveries d JOIN invoices i ON i.id=d.invoice_id WHERE i.voided_at IS NULL
        ORDER BY CASE d.status WHEN 'in_transit' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,d.scheduled_on IS NULL,d.scheduled_on,d.invoice_id DESC");
}
function save_delivery(PDO $db,array $user,int $id,array $body): array {
    $status=choice($body['status']??null,DELIVERY_STATES);
    $fields=[value_text($body['origin']??null,250),value_text($body['destination']??null,250,true),value_text($body['driver']??null,120),
        !empty($body['scheduled_on'])?checked_date($body['scheduled_on']):null,$status,value_text($body['receiver']??null,120,$status==='delivered'),
        value_text($body['notes']??null,600)];
    transact($db,function() use($db,$user,$id,$body,$fields,$status) {
        $invoice=invoice_row($db,$id,true);active_invoice($invoice);
        $old=one($db,'SELECT revision,completed_at FROM deliveries WHERE invoice_id=? FOR UPDATE',[$id]);
        if ((int)($body['revision']??-1)!==(int)($old['revision']??0))
            faan_fail('Gaarsiintu way is beddeshay. Dib u fur.','The delivery changed. Reopen it.',409);
        $completed=$status==='delivered'?($old['completed_at']??gmdate('Y-m-d H:i:s')):null;
        if ($old) run($db,'UPDATE deliveries SET origin=?,destination=?,driver=?,scheduled_on=?,status=?,receiver=?,notes=?,
            completed_at=?,actor=?,revision=revision+1 WHERE invoice_id=?',[...$fields,$completed,$user['username'],$id]);
        else run($db,'INSERT INTO deliveries (origin,destination,driver,scheduled_on,status,receiver,notes,completed_at,actor,invoice_id)
            VALUES (?,?,?,?,?,?,?,?,?,?)',[...$fields,$completed,$user['username'],$id]);
    });
    return ['saved'=>true];
}
function receivables(PDO $db): array {
    $today=faan_date();
    return ['today'=>$today,'invoices'=>all_rows($db,'SELECT id,customer,issue_date,due_on,total_cents-paid_cents AS due_cents,
        DATEDIFF(?,due_on) AS days_overdue FROM invoices WHERE voided_at IS NULL AND paid_cents<total_cents
        ORDER BY due_on IS NULL,due_on,id',[$today])];
}
function settings_save(PDO $db,array $body): array {
    $business=['name'=>value_text($body['name']??null,120,true),'phone'=>value_text($body['phone']??null,35),
        'address'=>value_text($body['address']??null,220),'email'=>value_text($body['email']??null,120)];
    if ($business['email'] && !filter_var($business['email'],FILTER_VALIDATE_EMAIL)) faan_fail('Email sax ah geli.', 'Enter a valid email address.');
    run($db,'UPDATE settings SET name=?,document_phone=?,address=?,email=? WHERE id=1',array_values($business));
    return $business;
}
function dashboard(PDO $db): array {
    $now=faan_date();$month=substr($now,0,7).'-01';$week=day_shift($now,-6);
    $counts=one($db,'SELECT COUNT(*) AS invoice_count,SUM(CASE WHEN paid_cents<total_cents THEN 1 ELSE 0 END) AS due_count,
        COALESCE(SUM(total_cents-paid_cents),0) AS due_cents FROM invoices WHERE voided_at IS NULL');
    $counts['due_count']=(int)$counts['due_count'];
    $amounts=one($db,'SELECT
        (SELECT COALESCE(SUM(total_cents),0) FROM invoices WHERE voided_at IS NULL AND issue_date BETWEEN ? AND ?) AS sales_cents,
        (SELECT COALESCE(SUM(p.amount_cents),0) FROM payments p JOIN invoices i ON i.id=p.invoice_id
            WHERE i.voided_at IS NULL AND p.paid_on BETWEEN ? AND ?) AS revenue_cents',[$month,$now,$month,$now]);
    $weekly=array_column(all_rows($db,'SELECT issue_date AS day,SUM(total_cents) AS sales_cents FROM invoices WHERE voided_at IS NULL
        AND issue_date BETWEEN ? AND ? GROUP BY issue_date',[$week,$now]),'sales_cents','day');
    $series=[];
    for ($i=0;$i<=6;$i++){ $day=day_shift($week,$i);$series[]=['day'=>$day,'sales_cents'=>$weekly[$day]??0]; }
    return $counts+$amounts+['today'=>$now,'series'=>$series,'business'=>company($db),'recent'=>
        all_rows($db,'SELECT '.INVOICE_COLUMNS.' FROM invoices WHERE voided_at IS NULL ORDER BY id DESC LIMIT 5')];
}
function reports(PDO $db,array $query): array {
    [$from,$to]=period($query,true);$dates=[$from,$to];
    return transact($db,function() use($db,$from,$to,$dates) {
        $summary=one($db,'SELECT COUNT(*) AS invoice_count,COALESCE(SUM(total_cents),0) AS sales_cents,
            COALESCE(SUM(discount_cents),0) AS discount_cents,
            COALESCE(SUM(total_cents-paid_cents),0) AS due_cents,
            COALESCE(SUM(CASE WHEN paid_cents=total_cents THEN 1 ELSE 0 END),0) AS settled_count
            FROM invoices WHERE voided_at IS NULL AND issue_date BETWEEN ? AND ?',$dates);
        $daily=all_rows($db,'SELECT day,SUM(val_count) AS invoice_count,SUM(sales) AS sales_cents,SUM(paid) AS paid_cents FROM (
            SELECT issue_date AS day,COUNT(*) AS val_count,SUM(total_cents) AS sales,0 AS paid
              FROM invoices WHERE voided_at IS NULL AND issue_date BETWEEN ? AND ? GROUP BY issue_date
            UNION ALL SELECT p.paid_on,0,0,SUM(p.amount_cents) FROM payments p JOIN invoices i ON i.id=p.invoice_id
              WHERE i.voided_at IS NULL AND p.paid_on BETWEEN ? AND ? GROUP BY p.paid_on
            ) d GROUP BY day ORDER BY day DESC',[...$dates,...$dates]);
        $methods=all_rows($db,'SELECT p.method,COUNT(*) AS payment_count,SUM(p.amount_cents) AS paid_cents FROM payments p
            JOIN invoices i ON i.id=p.invoice_id WHERE i.voided_at IS NULL AND p.paid_on BETWEEN ? AND ?
            GROUP BY p.method ORDER BY paid_cents DESC',$dates);
        $items=all_rows($db,'SELECT MIN(l.name) AS name,l.kind,l.unit,SUM(l.quantity_milli) AS quantity_milli,SUM(l.total_cents) AS sales_cents
            FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.voided_at IS NULL AND i.issue_date BETWEEN ? AND ?
            GROUP BY LOWER(l.name),l.kind,l.unit ORDER BY sales_cents DESC,name LIMIT 10',$dates);
        $finance=one($db,"SELECT
            (SELECT COALESCE(SUM(l.cost_cents),0) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id
              WHERE i.voided_at IS NULL AND i.issue_date BETWEEN ? AND ?) AS direct_cost_cents,
            (SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id
              WHERE i.voided_at IS NULL AND l.cost_cents IS NULL AND i.issue_date BETWEEN ? AND ?) AS missing_costs,
            (SELECT COALESCE(SUM(amount_cents),0) FROM expenses WHERE voided_at IS NULL AND occurred_on BETWEEN ? AND ?) AS expense_cents,
            (SELECT COALESCE(SUM(cost_cents),0) FROM stock_movements WHERE movement='waste' AND occurred_on BETWEEN ? AND ?) AS waste_cents",
            [...$dates,...$dates,...$dates,...$dates]);
        $gross=(int)$summary['sales_cents']-(int)$finance['direct_cost_cents'];
        return $summary+$finance+['from'=>$from,'to'=>$to,'gross_profit_cents'=>$gross,
            'operating_result_cents'=>$gross-(int)$finance['expense_cents']-(int)$finance['waste_cents'],
            'paid_cents'=>array_sum(array_column($methods,'paid_cents')),'daily'=>$daily,'methods'=>$methods,'items'=>$items,'business'=>company($db)];
    });
}
