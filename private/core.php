<?php
declare(strict_types=1);

final class FaanError extends RuntimeException {
    public function __construct(public int $status, public string $so, public string $en, public ?string $tag = null) {
        parent::__construct($en);
    }
}
function faan_fail(string $so, string $en, int $status = 400, ?string $tag = null): never {
    throw new FaanError($status, $so, $en, $tag);
}
function faan_date(): string { return (new DateTimeImmutable('now', new DateTimeZone('Africa/Nairobi')))->format('Y-m-d'); }
function day_shift(string $date, int $days): string { return (new DateTimeImmutable($date))->modify($days . ' days')->format('Y-m-d'); }
function checked_date(mixed $value): string {
    if (!is_string($value) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $m) || (int)$m[1] < 1900
        || !checkdate((int)$m[2], (int)$m[3], (int)$m[1])) {
        faan_fail('Geli taariikh sax ah.', 'Enter a valid date.');
    }
    return $value;
}
function value_text(mixed $value, int $max, bool $required = false): string {
    $value = is_string($value) ? trim($value) : '';
    $length = function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : preg_match_all('/./us', $value);
    if ($length === false || $length > $max || ($required && !$length)) {
        faan_fail('Hubi meelaha bannaan iyo dhererka qoraalka.', 'Check required fields and the text limits.');
    }
    return $value;
}
function decimal(mixed $value, int $places, int $max, int $min = 0): int {
    if (!is_string($value) || strlen($value) > 16 || !preg_match($places ? '/^\d+(?:\.\d{1,'.$places.'})?$/D' : '/^\d+$/D', $value)) {
        faan_fail('Geli qaddar sax ah.', $places ? "Enter a valid number with up to $places decimal places." : 'Enter a whole number.');
    }
    [$whole, $fraction] = array_pad(explode('.', $value, 2), 2, '');
    $factor = 10 ** $places;
    if ((float)$whole > intdiv($max, $factor)) faan_fail('Qaddarku xadka ayuu dhaafay.', 'The amount is outside the allowed range.');
    $amount = (int)$whole * $factor + (int)str_pad($fraction, $places, '0');
    if ($amount < $min || $amount > $max) faan_fail('Qaddarku xadka ayuu dhaafay.', 'The amount is outside the allowed range.');
    return $amount;
}
function positive_id(mixed $value): ?int {
    return filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: null;
}
function operation_key(mixed $value): string {
    if (!is_string($value) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D', $value)) {
        faan_fail('Dib u fur foomka.', 'Reopen the form and try again.');
    }
    return $value;
}
function choice(mixed $value, array $options): string {
    if (!is_string($value) || !in_array($value, $options, true)) faan_fail('Xulashada sax.', 'Select a valid option.');
    return $value;
}
function secure_request(): bool {
    return ($_SERVER['HTTPS'] ?? '') === 'on' || ($_SERVER['HTTPS'] ?? '') === '1'
        || ($_SERVER['SERVER_PORT'] ?? '') === '443' || getenv('FAAN_LOCAL_TEST') === '1';
}
function protected_transport(): void {
    if (!secure_request()) faan_fail('Ku fur bogga adigoo isticmaalaya HTTPS.', 'Open the website using HTTPS.', 403);
}
function start_faan_session(): void {
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.gc_maxlifetime', '28800');
    $storage = __DIR__.'/sessions';
    if (!is_dir($storage) && !@mkdir($storage, 0700) && !is_dir($storage)) {
        faan_fail('Kaydka gelitaanka lama heli karo.', 'The session directory is not writable.', 503);
    }
    session_save_path($storage);
    session_name('FAAN_SESSION');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => getenv('FAAN_LOCAL_TEST') !== '1', 'httponly' => true, 'samesite' => 'Lax']);
    if (!@session_start()) faan_fail('Fadhiga gelitaanka lama furi karo.', 'The sign-in session could not be opened.', 503);
}
function faan_config(): array {
    $path = __DIR__.'/config.php';
    if (!is_file($path)) faan_fail('Rakibidda marka hore dhammee.', 'Complete installation first.', 503, 'install_required');
    $config = require $path;
    if (!is_array($config) || empty($config['db_host']) || empty($config['db_name']) || empty($config['db_user'])) {
        faan_fail('Hubi xogta rakibidda.', 'Check the installation configuration.', 503);
    }
    return $config;
}
function database(array $config): PDO {
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $config['db_host'], $config['db_port'] ?? 3306, $config['db_name']);
    $pdo = new PDO($dsn, $config['db_user'], $config['db_password'] ?? '', [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_STRINGIFY_FETCHES => false,
    ]);
    $pdo->exec("SET time_zone = '+00:00'");
    return $pdo;
}
function run(PDO $db, string $sql, array $values = []): PDOStatement {
    $statement = $db->prepare($sql);
    foreach (array_values($values) as $index => $value) {
        $statement->bindValue($index + 1, $value, is_int($value) ? PDO::PARAM_INT : ($value === null ? PDO::PARAM_NULL : PDO::PARAM_STR));
    }
    $statement->execute();
    return $statement;
}
function one(PDO $db, string $sql, array $values = []): ?array {
    return run($db, $sql, $values)->fetch() ?: null;
}
function all_rows(PDO $db, string $sql, array $values = []): array {
    return run($db, $sql, $values)->fetchAll();
}
function transact(PDO $db, callable $work): mixed {
    for ($attempt = 0; ; $attempt++) {
        $db->beginTransaction();
        try {
            $result = $work();
            $db->commit();
            return $result;
        } catch (Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            if ($error instanceof PDOException && in_array((int)($error->errorInfo[1] ?? 0), [1205, 1213], true) && $attempt < 2) continue;
            throw $error;
        }
    }
}
function is_duplicate(Throwable $error): bool {
    return $error instanceof PDOException && (int)($error->errorInfo[1] ?? 0) === 1062;
}
function period(array $query, bool $yearLimit = false): array {
    $to = checked_date($query['to'] ?? faan_date());
    $from = checked_date($query['from'] ?? substr($to,0,7).'-01');
    if ($from > $to || $to > faan_date() || ($yearLimit && $to > day_shift($from,365))) {
        faan_fail('Dooro muddo sax ah.', 'Select a valid date range.');
    }
    return [$from, $to];
}
function company(PDO $db): array {
    return one($db, 'SELECT name, document_phone AS phone, address, email FROM settings WHERE id=1') ??
        ['name'=>'FAAN Logistics','phone'=>'610822205 / 610822202','address'=>'','email'=>''];
}
function normalize_numbers(array $data): array {
    $numeric = ['id','position','revision','catalog_id','customer_id','invoice_id','event_id','days_overdue','invoices','type',
        'quantity_milli','value_cents','active','local_pin','invoice_count','due_count','settled_count','payment_count',
        'missing_costs','discount_basis_points','opening','billed','paid','balance','charge','payment','next'];
    foreach ($data as $key => &$value) {
        if (is_array($value)) $value = normalize_numbers($value);
        elseif ($value !== null && is_string($key) && (str_ends_with($key,'_cents') || in_array($key,$numeric,true))) $value = (int)$value;
    }
    return $data;
}
function request_json(): array {
    if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') faan_fail('Codsigan lama oggola.', 'This request is not permitted.', 403);
    if (!str_starts_with(strtolower($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json')) faan_fail('Codsi sax ah dir.', 'Send JSON data.', 415);
    $body = file_get_contents('php://input', false, null, 0, 65537);
    if ($body === false || strlen($body) > 65536) faan_fail('Xogta codsigu way badan tahay.', 'Request is too large.', 413);
    try { $json = json_decode($body, true, 32, JSON_THROW_ON_ERROR); }
    catch (JsonException) { faan_fail('Codsiga sax.', 'Invalid request body.'); }
    if (!is_array($json)) faan_fail('Codsiga sax.', 'Invalid request body.');
    return $json;
}
