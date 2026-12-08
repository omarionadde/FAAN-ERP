<?php
declare(strict_types=1);

function capabilities(string $role): array {
    return match ($role) {
        'admin' => ['read','invoice.create','invoice.edit','invoice.void','payment.create','catalog.manage','report.view','user.manage',
            'settings.manage','stock.view','stock.manage','finance.manage','delivery.view','delivery.manage','debt.manage','customer.manage'],
        'sales' => ['read','invoice.create','invoice.edit','stock.view','delivery.view','delivery.manage','debt.manage','customer.manage'],
        'accountant' => ['read','invoice.edit','payment.create','report.view','stock.view','stock.manage','finance.manage','delivery.view','debt.manage','customer.manage'],
        default => ['read'],
    };
}
function permitted(array $user, string $capability): bool { return in_array($capability, capabilities($user['role']), true); }
function require_perm(array $user, string $capability): void {
    if (!permitted($user, $capability)) faan_fail('Doorkaagu hawshan ma oggola.', 'Your role does not permit this action.', 403);
}
function username(mixed $value): string {
    $name = is_string($value) ? strtolower(trim($value)) : '';
    if (!preg_match('/^[a-z0-9][a-z0-9_.-]{2,31}$/D', $name)) {
        faan_fail('Magaca isticmaalku ha noqdo 3 ilaa 32 xaraf.', 'Use 3–32 characters for the username.');
    }
    return $name;
}
function runtime_secret(bool $create = false): string {
    $file = __DIR__.'/runtime.php';
    if ($create && !is_file($file)) {
        $secret = bin2hex(random_bytes(32));
        $handle = @fopen($file, 'x');
        if (!$handle) faan_fail('Galka private ma qori karo.', 'The private directory is not writable.', 503);
        chmod($file, 0600);
        $result = fwrite($handle, "<?php\nreturn '".$secret."';\n");
        fclose($handle);
        if (!$result) faan_fail('Rakibidda lama kaydin.', 'Installation could not save its private key.', 503);
    }
    if (!is_file($file)) faan_fail('Rakibidda marka hore dhammee.', 'Complete installation first.', 503, 'install_required');
    $secret = require $file;
    if (!is_string($secret) || !preg_match('/^[a-f0-9]{64}$/D', $secret)) faan_fail('Furaha nidaamka lama heli karo.', 'The installation key is unavailable.', 503);
    return $secret;
}
function password_material(string $password, string $secret): string {
    return base64_encode(hash_hmac('sha256', $password, hex2bin($secret), true));
}
function make_hash(string $password, string $secret): string {
    return password_hash(password_material($password, $secret), PASSWORD_BCRYPT, ['cost'=>12]);
}
function owner_created(PDO $db): bool { return one($db, 'SELECT id FROM staff WHERE is_owner=1 LIMIT 1') !== null; }
function installer(PDO $db, array $config, array $form): void {
    $setup = $config['setup_key'] ?? '';
    if (!is_string($setup) || strlen($setup) < 24 || str_starts_with($setup, 'REPLACE_')) {
        faan_fail('Dooro fure rakibid oo gaar ah.', 'Set a unique setup key in private/config.php.');
    }
    $given = $form['setup_key'] ?? '';
    if (!is_string($given) || !hash_equals($setup, $given)) faan_fail('Furaha rakibiddu waa khalad.', 'Invalid setup key.', 403);
    $name = value_text($form['name'] ?? null, 120, true);
    $user = username($form['username'] ?? null);
    $password = $form['password'] ?? '';
    if (!is_string($password) || strlen($password) < 15 || strlen($password) > 128 || $password !== ($form['confirm'] ?? null)) {
        faan_fail('Furaha milkiiluhu ha noqdo ugu yaraan 15 xaraf. Labada fure ha is waafaqaan.', 'Use at least 15 characters and confirm the owner password.');
    }
    transact($db, function () use ($db,$name,$user,$password) {
        if (!one($db, 'SELECT id FROM settings WHERE id=1 FOR UPDATE')) faan_fail('Soo geli SQL-ka marka hore.', 'Import private/schema.sql first.');
        if (owner_created($db)) faan_fail('Nidaamka hore ayaa loo rakibay.', 'This system is already installed.', 409);
        run($db,'INSERT INTO staff (username,name,role,is_owner,password_hash) VALUES (?,?,?,1,?)',[$user,$name,'admin',make_hash($password,runtime_secret(true))]);
    });
}
function login_limit(PDO $db, string $claim, int $limit): bool {
    $now = time();
    return transact($db, function () use ($db,$claim,$limit,$now) {
        run($db,'INSERT IGNORE INTO login_limits (claim,hits,resets_at) VALUES (?,0,?)',[$claim,$now+900]);
        $row = one($db,'SELECT hits,resets_at FROM login_limits WHERE claim=? FOR UPDATE',[$claim]);
        $hits = (int)$row['hits'];
        $reset = (int)$row['resets_at'];
        if ($reset <= $now) { $hits = 0; $reset = $now + 900; }
        if ($hits >= $limit) return false;
        run($db,'UPDATE login_limits SET hits=?,resets_at=? WHERE claim=?',[$hits+1,$reset,$claim]);
        return true;
    });
}
function login(PDO $db, array $body): array {
    if (!owner_created($db)) faan_fail('Rakibidda marka hore dhammee.', 'Complete installation first.', 503, 'install_required');
    $name = username($body['username'] ?? null);
    $password = $body['password'] ?? '';
    $bad = static fn() => faan_fail('Magaca isticmaalaha ama furuhu waa khalad.', 'Incorrect username or password.', 401);
    if (!is_string($password) || $password === '' || strlen($password) > 128) $bad();
    $ip = 'ip:'.hash('sha256', $_SERVER['REMOTE_ADDR'] ?? '');
    if (!login_limit($db,$ip,60) || !login_limit($db,'user:'.$name,5)) {
        faan_fail('Isku dayo badan. Dib u isku day 15 daqiiqo gudahood.', 'Too many attempts. Try again in 15 minutes.', 429);
    }
    $staff = one($db,'SELECT id,password_hash,is_owner,credential_version,active FROM staff WHERE username=?',[$name]);
    $valid = password_verify(password_material($password,runtime_secret()), $staff['password_hash'] ??
        '$2y$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi');
    if (!$staff || !$valid || !$staff['active'] || (!$staff['is_owner'] && !preg_match('/^[0-9]{8}$/D',$password))) $bad();
    run($db,'DELETE FROM login_limits WHERE claim=? OR resets_at<=?', ['user:'.$name,time()]);
    session_regenerate_id(true);
    $_SESSION = ['staff_id'=>(int)$staff['id'],'staff_version'=>(int)$staff['credential_version'],'expires'=>time()+28800];
    return ['signed_in'=>true];
}
function authenticated(PDO $db): array {
    if (empty($_SESSION['staff_id']) || ($_SESSION['expires'] ?? 0) <= time()) {
        if (!owner_created($db)) faan_fail('Rakibidda marka hore dhammee.', 'Complete installation first.', 503, 'install_required');
        faan_fail('Magaca iyo furaha ku gal.', 'Sign in to continue.', 401, 'staff_login');
    }
    $user = one($db,'SELECT id,name,username,role,active,is_owner,credential_version FROM staff WHERE id=?',[(int)$_SESSION['staff_id']]);
    if (!$user || !$user['active'] || (int)$user['credential_version'] !== $_SESSION['staff_version']) {
        $_SESSION = [];
        faan_fail('Dib u gal nidaamka.', 'Sign in again.', 401, 'staff_login');
    }
    return $user;
}
function sign_out(): array {
    $_SESSION=[];
    $options=session_get_cookie_params();
    setcookie(session_name(),'',[
        'expires'=>time()-3600,'path'=>$options['path'],'secure'=>$options['secure'],'httponly'=>true,'samesite'=>'Lax',
    ]);
    session_destroy();
    return ['signed_out'=>true];
}
function staff_list(PDO $db, array $actor): array {
    $users=all_rows($db,"SELECT id,username,name,role,active,1 AS local_pin FROM staff WHERE is_owner=0 ORDER BY active DESC,name");
    return ['users'=>$users,'signed_in_username'=>$actor['username'],'owner'=>(bool)$actor['is_owner']];
}
function save_staff(PDO $db, array $actor, array $body): array {
    $id=positive_id($body['id']??null);
    $name=value_text($body['name']??null,120,true);
    $user=username($body['username']??null);
    $role=choice($body['role']??null,['admin','sales','accountant','viewer']);
    $active=($body['active']??false)===true ? 1 : 0;
    $pin=$body['password']??'';
    if ((!$id || $pin !== '') && (!is_string($pin) || !preg_match('/^[0-9]{8}$/D',$pin))) {
        faan_fail('PIN-ku waa inuu noqdaa 8 lambar.', 'Enter an eight-digit PIN.');
    }
    $hash=$pin !== '' ? make_hash($pin,runtime_secret()) : null;
    try {
        transact($db,function () use ($db,$actor,$id,$name,$user,$role,$active,$hash) {
            $old=$id ? one($db,'SELECT * FROM staff WHERE id=? FOR UPDATE',[$id]) : null;
            if ($id && (!$old || $old['is_owner'] || $id===$actor['id'])) faan_fail('Akoonka lama beddeli karo.', 'This account cannot be changed.', 409);
            if (!$actor['is_owner'] && ($role==='admin' || ($old['role']??null)==='admin')) {
                faan_fail('Milkiilaha ayaa maamula maamulayaasha.', 'Only the owner can manage administrator accounts.', 403);
            }
            if ($old) {
                $bump = $hash !== null || $old['username'] !== $user || (int)$old['active'] !== $active ? 1 : 0;
                run($db,'UPDATE staff SET name=?,username=?,role=?,active=?,password_hash=COALESCE(?,password_hash),
                    credential_version=credential_version+? WHERE id=?',[$name,$user,$role,$active,$hash,$bump,$id]);
            } else {
                run($db,'INSERT INTO staff (username,name,role,active,password_hash) VALUES (?,?,?,?,?)',[$user,$name,$role,$active,$hash]);
                $id=(int)$db->lastInsertId();
            }
            if ($hash) run($db,'DELETE FROM login_limits WHERE claim=?',['user:'.$user]);
            run($db,'INSERT INTO staff_audit (actor_id,member_id,role,active) VALUES (?,?,?,?)',[(int)$actor['id'],$id,$role,$active]);
        });
    } catch (Throwable $error) {
        if (is_duplicate($error)) faan_fail('Magacan hore ayaa loo qaatay.', 'This username is already in use.', 409);
        throw $error;
    }
    return ['saved'=>true];
}
