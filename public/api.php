<?php
declare(strict_types=1);
ini_set('display_errors', '0');
require dirname(__DIR__).'/private/core.php';
require dirname(__DIR__).'/private/auth.php';
require dirname(__DIR__).'/private/verification.php';
require dirname(__DIR__).'/private/invoicing.php';
require dirname(__DIR__).'/private/operations.php';

function document_api(PDO $db, array $user, string $route, string $verb): array {
    if (preg_match('~^invoices/([1-9][0-9]{0,12})(?:/(payments|costing|due|delivery))?$~D',$route,$match)) {
        $id=(int)$match[1];$part=$match[2]??'';
        switch ($verb.':'.$part) {
            case 'GET:': return invoice_detail($db,$id);
            case 'PUT:':
            case 'DELETE:':
                require_perm($user,$verb==='PUT'?'invoice.edit':'invoice.void');
                return change_invoice($db,$user,$id,request_json(),$verb==='DELETE');
            case 'POST:payments':
                require_perm($user,'payment.create');
                return record_payment($db,$id,request_json());
            case 'POST:due':
                require_perm($user,'debt.manage');
                return update_due($db,$id,request_json());
            case 'GET:costing':
                require_perm($user,'finance.manage');active_invoice(invoice_row($db,$id));
                return invoice_lines($db,$id);
            case 'POST:costing':
                require_perm($user,'finance.manage');
                return update_line_cost($db,$id,request_json());
            case 'GET:delivery':
                require_perm($user,'delivery.view');return get_delivery($db,$id);
            case 'POST:delivery':
                require_perm($user,'delivery.manage');return save_delivery($db,$user,$id,request_json());
        }
    }
    if (preg_match('~^customer-statements/([ci])([1-9][0-9]{0,12})$~D',$route,$m) && $verb==='GET')
        return statement($db,$m[1],(int)$m[2],$_GET);
    if (preg_match('~^customers/([1-9][0-9]{0,12})$~D',$route,$m) && $verb==='PUT') {
        require_perm($user,'customer.manage');return save_customer($db,request_json(),(int)$m[1]);
    }
    if (preg_match('~^expenses/([1-9][0-9]{0,12})(/void)?$~D',$route,$m)) {
        require_perm($user,'finance.manage');
        if ($verb==='GET' && empty($m[2])) return expense_one($db,(int)$m[1]);
        if ($verb==='POST' && !empty($m[2])) return void_expense($db,$user,(int)$m[1],request_json());
    }
    if (preg_match('~^catalog/([1-9][0-9]{0,12})$~D',$route,$m)) {
        require_perm($user,'catalog.manage');
        if ($verb==='PUT') return save_catalog($db,request_json(),(int)$m[1]);
        if ($verb==='DELETE') { request_json();return delete_catalog($db,(int)$m[1]); }
    }
    faan_fail('Bogga lama helin.', 'Page not found.',404);
}
function dispatch(PDO $db, string $route, string $verb): array {
    if ($verb==='POST' && $route==='staff-login') return login($db,request_json());
    if ($verb==='POST' && $route==='staff-logout') { request_json();return sign_out(); }
    $user=authenticated($db);
    session_write_close();
    switch ($verb.':'.$route) {
        case 'GET:session': return ['name'=>$user['name'],'username'=>$user['username'],'role'=>$user['role'],
            'owner'=>(bool)$user['is_owner'],'password_login'=>true,'capabilities'=>capabilities($user['role'])];
        case 'GET:dashboard': return dashboard($db);
        case 'GET:settings': return company($db);
        case 'POST:settings': require_perm($user,'settings.manage');return settings_save($db,request_json());
        case 'GET:invoices': return invoice_list($db,$_GET);
        case 'POST:invoices': require_perm($user,'invoice.create'); return create_invoice($db,$user,request_json());
        case 'GET:catalog': return catalog_list($db,$_GET);
        case 'POST:catalog': require_perm($user,'catalog.manage');return save_catalog($db,request_json(),null);
        case 'GET:customers': return customer_list($db,$_GET);
        case 'POST:customers': require_perm($user,'customer.manage');return save_customer($db,request_json(),null);
        case 'GET:users': require_perm($user,'user.manage');return staff_list($db,$user);
        case 'POST:users': require_perm($user,'user.manage');return save_staff($db,$user,request_json());
        case 'GET:reports': require_perm($user,'report.view');return reports($db,$_GET);
        case 'GET:stock': require_perm($user,'stock.view');return inventory_view($db,$user);
        case 'POST:stock': require_perm($user,'stock.manage');return inventory_move($db,$user,request_json());
        case 'GET:expenses': require_perm($user,'finance.manage');return expense_range($db,$_GET);
        case 'POST:expenses': require_perm($user,'finance.manage');return save_expense($db,$user,request_json());
        case 'GET:deliveries': require_perm($user,'delivery.view');return deliveries_list($db);
        case 'GET:receivables': return receivables($db);
        default: return document_api($db,$user,$route,$verb);
    }
}
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
$somali=str_starts_with(strtolower($_SERVER['HTTP_ACCEPT_LANGUAGE']??''),'so');
try {
    protected_transport();
    $config=faan_config();
    runtime_secret();
    $route=$_GET['r']??'';
    if (!is_string($route) || strlen($route)>100) faan_fail('Bogga lama helin.', 'Page not found.',404);
    start_faan_session();
    $result=normalize_numbers(dispatch(database($config),$route,$_SERVER['REQUEST_METHOD']??'GET'));
} catch (FaanError $error) {
    http_response_code($error->status);
    $result=['error'=>$somali?$error->so:$error->en,'code'=>$error->tag];
} catch (Throwable $error) {
    $missingSchema = $error instanceof PDOException && $error->getCode()==='42S02';
    http_response_code($missingSchema?503:500);
    if(getenv('FAAN_LOCAL_TEST')==='1') error_log($error->__toString());
    else error_log('FAAN ERP request failed ['.$error::class.'] '.$error->getCode());
    $result=$missingSchema
        ? ['error'=>$somali?'Soo geli faylka SQL-ka marka hore.':'Import private/schema.sql first.','code'=>'install_required']
        : ['error'=>$somali?'Nidaamka cilad ayaa ku dhacday.':'The system could not complete this request.'];
}
echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR);
