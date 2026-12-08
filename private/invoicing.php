<?php
declare(strict_types=1);

const INVOICE_COLUMNS='id,customer,phone,customer_id,issue_date,due_on,notes,seller_name,seller_phone,seller_address,seller_email,discount_cents,discount_basis_points,total_cents,paid_cents,revision,voided_at,void_reason';
const PAY_METHODS=['cash','mobile','bank','other'];
const MAX_INVOICE_LINES=41;

function invoice_row(PDO $db, int $id, bool $lock = false): array {
    $row=one($db,'SELECT '.INVOICE_COLUMNS.' FROM invoices WHERE id=?'.($lock?' FOR UPDATE':''),[$id]);
    if (!$row) faan_fail('Invoice-ka lama helin.', 'Invoice not found.',404);
    return $row;
}
function invoice_lines(PDO $db, int $id): array {
    return all_rows($db,'SELECT position,name,kind,unit,quantity_milli,price_cents,total_cents,cost_cents,cost_source FROM invoice_lines WHERE invoice_id=? ORDER BY position',[$id]);
}
function invoice_payments(PDO $db, int $id): array {
    return all_rows($db,'SELECT id,amount_cents,method,paid_on FROM payments WHERE invoice_id=? ORDER BY paid_on,id',[$id]);
}
function invoice_detail(PDO $db, int $id): array {
    $row=invoice_row($db,$id);
    $delivery=one($db,'SELECT origin,destination,scheduled_on FROM deliveries WHERE invoice_id=?',[$id]);
    $row['document_phone']=company($db)['phone'];
    $row['delivery_origin']=$delivery['origin']??null;
    $row['delivery_destination']=$delivery['destination']??null;
    $row['delivery_date']=$delivery['scheduled_on']??null;
    $row['lines']=array_map(function(array $line): array { unset($line['cost_cents'],$line['cost_source']); return $line; },invoice_lines($db,$id));
    $row['verification_token']=document_token($id);
    $row['payments']=array_map(static function(array $payment) use ($id): array {
        $payment['verification_token']=document_token($id,(int)$payment['id']);
        return $payment;
    },invoice_payments($db,$id));
    return $row;
}
function active_invoice(array $row): void {
    if ($row['voided_at']) faan_fail('Invoice-kan waa la tirtiray.', 'This invoice has been deleted.',409);
}
function valid_kind_unit(mixed $kind, mixed $unit): array {
    $kind=choice($kind,['product','service']);
    return [$kind,choice($unit,$kind==='service'?['service']:['kg','piece'])];
}
function due_date(mixed $value,string $issue): ?string {
    if ($value===null || $value==='') return null;
    $due=checked_date($value);
    if ($due<$issue) faan_fail('Maalinta bixintu kama horreyn karto invoice-ka.', 'The due date cannot be earlier than the invoice date.');
    return $due;
}
function invoice_payload(PDO $db, array $body): array {
    $issue=checked_date($body['issue_date']??null);
    if ($issue>faan_date()) faan_fail('Taariikhda invoice-ku mustaqbal ma noqon karto.', 'The invoice date cannot be in the future.');
    $items=$body['lines']??null;
    $directAmount=$body['direct_amount']??'';
    if (!is_array($items) || !array_is_list($items))
        faan_fail('Hubi safafka invoice-ka.', 'Check the invoice lines.');
    if ($directAmount!=='') $items[]=['kind'=>'service','direct_amount'=>$directAmount];
    if (count($items)>MAX_INVOICE_LINES)
        faan_fail('Waxaad geli kartaa ugu badnaan 41 saf.', 'Enter up to 41 invoice lines.');
    if (!$items)
        faan_fail('Geli lacag toos ah ama ku dar saf invoice-ka.', 'Enter a direct amount or add an invoice line.');
    $customerId=positive_id($body['customer_id']??null);
    if ($customerId && !one($db,'SELECT id FROM customers WHERE id=?',[$customerId])) faan_fail('Macmiilka lama helin.','Customer not found.',404);
    $total=0;$lines=[];
    foreach ($items as $line) {
        if (!is_array($line)) faan_fail('Safka invoice-ka sax.','Check the invoice line.');
        $direct=$line['direct_amount']??'';
        $name=value_text($line['name']??null,120,$direct==='');
        if ($direct!=='') {
            $price=$amount=decimal($direct,2,9999999999,1);
            $kind=$name===''?'service':choice($line['kind']??null,['product','service']);
            $name=$name===''?'Direct amount':$name;
            $unit='flat';$qty=0;
        } else {
            [$kind,$unit]=valid_kind_unit($line['kind']??null,$line['unit']??null);
            $qty=$unit==='kg'?decimal($line['quantity']??null,3,99999999,1):1000*decimal($line['quantity']??null,0,99999,1);
            $price=decimal($line['price']??null,2,9999999);
            $amount=intdiv($qty*$price+500,1000);
        }
        $total+=$amount;
        $lines[]=['name'=>$name,'kind'=>$kind,'unit'=>$unit,'quantity_milli'=>$qty,'price_cents'=>$price,'total_cents'=>$amount];
    }
    return ['customer'=>value_text($body['customer']??null,120,true),'phone'=>value_text($body['phone']??null,35),
        'customer_id'=>$customerId,'issue_date'=>$issue,'due_on'=>due_date($body['due_on']??null,$issue),
        'notes'=>value_text($body['notes']??null,1000),'subtotal_cents'=>$total,'lines'=>$lines];
}
function invoice_discount(array $body, int $subtotal, array $current = []): array {
    if (!array_key_exists('discount_value',$body)) {
        $basis = isset($current['discount_basis_points']) ? (int)$current['discount_basis_points'] : null;
        $fixed = (int)($current['discount_cents']??0);
    } else {
        $mode = choice($body['discount_type']??'amount',['amount','percent']);
        $input = $body['discount_value'];
        if ($input === '') return [0,null];
        $basis = $mode === 'percent' ? decimal($input,2,10000) : null;
        $fixed = $basis === null ? decimal($input,2,$subtotal) : 0;
    }
    $discount = $basis === null ? $fixed : intdiv($subtotal*$basis+5000,10000);
    if ($discount>$subtotal) faan_fail('Qiimo-dhimistu kama badnaan karto wadarta hoose.', 'The discount cannot exceed the subtotal.');
    return [$discount,$basis];
}
function recorded_stock(PDO $db, int $id): array {
    $stock=one($db,'SELECT catalog_id,quantity_milli,value_cents FROM stock_items WHERE catalog_id=? FOR UPDATE',[$id]);
    if (!$stock) faan_fail('Marka hore geli kaydka badeecadda.', 'Record stock in for this product first.',409);
    return $stock;
}
function write_stock(PDO $db, array $stock, string $movement, int $qty, int $value, string $key, string $date, ?int $invoice,
    string $note, string $actor, ?int $reverse = null): int {
    $onHand=(int)$stock['quantity_milli'];$stockValue=(int)$stock['value_cents'];$id=(int)$stock['catalog_id'];
    if ($movement!=='purchase') {
        if ($qty>$onHand) faan_fail('Kaydku kuma filna qaddarkan.', 'There is not enough stock for this quantity.',409);
        $value=intdiv($stockValue,$onHand)*$qty+intdiv(($stockValue%$onHand)*$qty+intdiv($onHand,2),$onHand);
    }
    $quantity=$movement==='purchase'?$onHand+$qty:$onHand-$qty;
    $newValue=$movement==='purchase'?$stockValue+$value:$stockValue-$value;
    if ($quantity>999999999 || $newValue>1000000000000) faan_fail('Qaddarka kaydku xadka ayuu dhaafay.','The stock balance exceeds its allowed limit.',409);
    run($db,'UPDATE stock_items SET quantity_milli=?,value_cents=? WHERE catalog_id=?',[$quantity,$newValue,$id]);
    run($db,'INSERT INTO stock_movements (catalog_id,request_id,movement,quantity_milli,cost_cents,occurred_on,invoice_id,note,actor,reverses_movement_id)
        VALUES (?,?,?,?,?,?,?,?,?,?)',[$id,$key,$movement,$qty,$value,$date,$invoice,$note,$actor,$reverse]);
    return $value;
}
function uses_stock_quantity(array $line): bool {
    return $line['kind']==='product' && $line['unit']!=='flat';
}
function add_invoice_line(PDO $db, int $invoice, int $revision, int $at, array $line, string $date, string $actor, ?int $cost = null): void {
    $source=$cost===null?null:'manual';
    if (uses_stock_quantity($line)) {
        $stock=one($db,"SELECT s.catalog_id,s.quantity_milli,s.value_cents FROM stock_items s JOIN catalog c ON c.id=s.catalog_id
            WHERE c.name=? AND c.kind='product' AND c.unit=? FOR UPDATE",[$line['name'],$line['unit']]);
        if ($stock) {
            $cost=write_stock($db,$stock,'sale',$line['quantity_milli'],0,"invoice-$invoice-$revision-$at",$date,$invoice,'',$actor);
            $source='stock';
        }
    }
    store_invoice_line($db,$invoice,$at,$line,$cost,$source);
}
function store_invoice_line(PDO $db, int $invoice, int $at, array $line, ?int $cost, ?string $source): void {
    run($db,'INSERT INTO invoice_lines (invoice_id,position,name,kind,unit,quantity_milli,price_cents,total_cents,cost_cents,cost_source)
        VALUES (?,?,?,?,?,?,?,?,?,?)',[$invoice,$at,$line['name'],$line['kind'],$line['unit'],$line['quantity_milli'],
        $line['price_cents'],$line['total_cents'],$cost,$source]);
}
function reverse_stock(PDO $db, int $id, string $actor): void {
    $entries=all_rows($db,"SELECT m.* FROM stock_movements m WHERE m.invoice_id=? AND m.movement='sale' AND NOT EXISTS (
        SELECT 1 FROM stock_movements r WHERE r.reverses_movement_id=m.id) ORDER BY m.catalog_id,m.id",[$id]);
    foreach ($entries as $entry) {
        $stock=recorded_stock($db,(int)$entry['catalog_id']);
        write_stock($db,$stock,'purchase',(int)$entry['quantity_milli'],(int)$entry['cost_cents'],
            'reverse-sale-'.$entry['id'],faan_date(),$id,'',$actor,(int)$entry['id']);
    }
}
function add_payment_row(PDO $db,int $id,string $key,int $amount,string $method,string $date): void {
    run($db,'INSERT INTO payments (request_id,invoice_id,amount_cents,method,paid_on) VALUES (?,?,?,?,?)',[$key,$id,$amount,$method,$date]);
    run($db,'UPDATE invoices SET paid_cents=paid_cents+? WHERE id=?',[$amount,$id]);
}
function create_invoice(PDO $db,array $user,array $body): array {
    $key=operation_key($body['request_id']??null);
    $find=static fn()=>one($db,'SELECT id FROM invoices WHERE request_id=?',[$key]);
    if ($existing=$find()) return $existing;
    $data=invoice_payload($db,$body);
    [$discount,$basis]=invoice_discount($body,$data['subtotal_cents']);
    $total=$data['subtotal_cents']-$discount;
    $paid=decimal(($body['paid']??'') ?: '0',2,$total);
    $method=$paid ? choice($body['method']??null,PAY_METHODS) : 'cash';
    $seller=company($db);
    try {
        return transact($db,function () use ($db,$key,$data,$seller,$discount,$basis,$total,$paid,$method,$user) {
            run($db,'INSERT INTO invoices (request_id,customer,phone,customer_id,issue_date,due_on,notes,
                seller_name,seller_phone,seller_address,seller_email,discount_cents,discount_basis_points,total_cents) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                [$key,$data['customer'],$data['phone'],$data['customer_id'],$data['issue_date'],$data['due_on'],$data['notes'],
                $seller['name'],$seller['phone'],$seller['address'],$seller['email'],$discount,$basis,$total]);
            $id=(int)$db->lastInsertId();
            foreach ($data['lines'] as $index=>$line) add_invoice_line($db,$id,1,$index,$line,$data['issue_date'],$user['username']);
            if ($paid) add_payment_row($db,$id,$key,$paid,$method,$data['issue_date']);
            return ['id'=>$id];
        });
    } catch (Throwable $error) {
        if (is_duplicate($error) && ($existing=$find())) return $existing;
        throw $error;
    }
}
function invoice_line_key(array $line): string {
    return serialize([strtolower($line['name']),$line['kind'],$line['unit'],(int)$line['quantity_milli']]);
}
function change_invoice(PDO $db,array $user,int $id,array $body,bool $void): array {
    $key=operation_key($body['request_id']??null);
    $revision=positive_id($body['revision']??null);
    $kind=$void?'void':'edit';
    $new=$void?null:invoice_payload($db,$body);
    return transact($db,function () use ($db,$user,$id,$body,$void,$key,$revision,$kind,$new) {
        $invoice=invoice_row($db,$id,true);
        $found=one($db,'SELECT invoice_id,kind FROM invoice_changes WHERE request_id=? FOR UPDATE',[$key]);
        if ($found) {
            if ((int)$found['invoice_id']===$id && $found['kind']===$kind) return ['id'=>$id];
            faan_fail('Tixraacan hore ayaa loo isticmaalay.', 'This request reference was already used.',409);
        }
        active_invoice($invoice);
        if ((int)$invoice['revision']!==$revision) faan_fail('Invoice-ku wuu is beddelay. Dib u fur.', 'The invoice changed. Reopen it.',409);
        $old=invoice_lines($db,$id);$payments=invoice_payments($db,$id);$paid=(int)$invoice['paid_cents'];
        $reason=$void?value_text($body['reason']??null,500,true):'';
        if ($void && $paid && (($body['refunded']??false)!==true || ($body['confirmed_paid']??null)!==$paid)) {
            faan_fail('Xaqiiji in lacagtii la celiyay.', 'Confirm that recorded payments were returned.',409);
        }
        if (!$void) {
            [$discount,$basis]=invoice_discount($body,$new['subtotal_cents'],$invoice);
            $total=$new['subtotal_cents']-$discount;
            if ($total<$paid || ($payments && $new['issue_date']>$payments[0]['paid_on'])) {
                faan_fail('Xogta cusubi waxay ka hor imanaysaa lacagihii hore.', 'The total or date conflicts with a recorded payment.',409);
            }
        }
        run($db,'INSERT INTO invoice_changes (request_id,invoice_id,kind,revision,actor_id,reason,snapshot) VALUES (?,?,?,?,?,?,?)',
            [$key,$id,$kind,$revision,(int)$user['id'],$reason,json_encode(['invoice'=>$invoice,'lines'=>$old,'payments'=>$payments],JSON_THROW_ON_ERROR)]);
        if ($void) {
            reverse_stock($db,$id,$user['username']);
            run($db,'UPDATE invoices SET voided_at=UTC_TIMESTAMP(),void_reason=?,revision=revision+1 WHERE id=?',[$reason,$id]);
            return ['id'=>$id];
        }
        $lines=$new['lines'];
        $stockKeys=fn(array $rows):array=>array_values(array_map('invoice_line_key',array_filter($rows,'uses_stock_quantity')));
        $sameStock=$stockKeys($old)===$stockKeys($lines);
        $previous=[];
        foreach ($old as $line) $previous[invoice_line_key($line)][]=$line;
        run($db,'UPDATE invoices SET customer=?,phone=?,customer_id=?,issue_date=?,due_on=?,notes=?,
            discount_cents=?,discount_basis_points=?,total_cents=?,revision=revision+1 WHERE id=?',
            [$new['customer'],$new['phone'],$new['customer_id'],$new['issue_date'],$new['due_on'],$new['notes'],$discount,$basis,$total,$id]);
        if (!$sameStock) reverse_stock($db,$id,$user['username']);
        run($db,'DELETE FROM invoice_lines WHERE invoice_id=?',[$id]);
        foreach ($lines as $at=>$line) {
            $keyForLine=invoice_line_key($line);
            $prior=empty($previous[$keyForLine])?null:array_shift($previous[$keyForLine]);
            $cost=isset($prior['cost_cents'])?(int)$prior['cost_cents']:null;
            $source=$prior['cost_source']??null;
            if ($sameStock || !uses_stock_quantity($line)) {
                store_invoice_line($db,$id,$at,$line,$cost,$source);
            } else {
                add_invoice_line($db,$id,$revision+1,$at,$line,$new['issue_date'],$user['username'],$source==='manual'?$cost:null);
            }
        }
        return ['id'=>$id];
    });
}
function record_payment(PDO $db,int $id,array $body): array {
    $key=operation_key($body['request_id']??null);
    transact($db,function () use ($db,$id,$key,$body) {
        $invoice=invoice_row($db,$id,true);
        active_invoice($invoice);
        $old=one($db,'SELECT invoice_id FROM payments WHERE request_id=?',[$key]);
        if ($old && (int)$old['invoice_id']===$id) return;
        if ($old) faan_fail('Tixraacan hore ayaa loo isticmaalay.', 'This payment reference was already used.',409);
        $date=checked_date($body['paid_on']??null);
        if ($date<$invoice['issue_date'] || $date>faan_date()) faan_fail('Taariikhda lacagtu sax ma aha.', 'The payment date is outside the allowed range.');
        $amount=decimal($body['amount']??null,2,(int)$invoice['total_cents']-(int)$invoice['paid_cents'],1);
        add_payment_row($db,$id,$key,$amount,choice($body['method']??null,PAY_METHODS),$date);
    });
    return invoice_detail($db,$id);
}
function update_due(PDO $db,int $id,array $body): array {
    transact($db,function () use ($db,$id,$body) {
        $record=invoice_row($db,$id,true);active_invoice($record);
        run($db,'UPDATE invoices SET due_on=?,revision=revision+1 WHERE id=?',[due_date($body['due_on']??null,$record['issue_date']),$id]);
    });
    return ['saved'=>true];
}
function update_line_cost(PDO $db,int $id,array $body): array {
    $position=filter_var($body['position']??null,FILTER_VALIDATE_INT,['options'=>['min_range'=>0,'max_range'=>MAX_INVOICE_LINES-1]]);
    if ($position===false) faan_fail('Dooro saf invoice-ka.', 'Choose an invoice line.');
    $amount=decimal($body['amount']??null,2,9999999999);
    transact($db,function () use ($db,$id,$position,$amount) {
        $record=invoice_row($db,$id,true);active_invoice($record);
        $line=one($db,'SELECT cost_source FROM invoice_lines WHERE invoice_id=? AND position=?',[$id,$position]);
        if (!$line || $line['cost_source']==='stock') faan_fail('Kharashka safkan lama beddeli karo.', 'This line cost cannot be changed.',409);
        run($db,"UPDATE invoice_lines SET cost_cents=?,cost_source='manual' WHERE invoice_id=? AND position=?",[$amount,$id,$position]);
        run($db,'UPDATE invoices SET revision=revision+1 WHERE id=?',[$id]);
    });
    return ['saved'=>true];
}
function invoice_list(PDO $db,array $query): array {
    $search=value_text($query['q']??null,120);
    $state=choice($query['status']??'',['','paid','partial','unpaid','deleted']);
    $before=positive_id($query['before']??null);
    $where=match($state){
        'deleted'=>'voided_at IS NOT NULL','paid'=>'voided_at IS NULL AND paid_cents=total_cents',
        'partial'=>'voided_at IS NULL AND paid_cents>0 AND paid_cents<total_cents',
        'unpaid'=>'voided_at IS NULL AND paid_cents=0 AND total_cents>0',default=>'voided_at IS NULL',
    };
    $rows=all_rows($db,'SELECT '.INVOICE_COLUMNS.' FROM invoices WHERE '.$where.
        " AND (?=0 OR id<?) AND (LOCATE(?,customer)>0 OR LOCATE(?,phone)>0 OR LOCATE(?, CONCAT('INV-', LPAD(id,GREATEST(6,CHAR_LENGTH(id)),'0')))>0)
        ORDER BY id DESC LIMIT 31",[$before??0,$before??0,$search,$search,$search]);
    $invoices=array_slice($rows,0,30);
    return ['invoices'=>$invoices,'next'=>count($rows)>30?$invoices[29]['id']:null];
}
