<?php
declare(strict_types=1);
ini_set('display_errors', '0');
require dirname(__DIR__).'/private/core.php';
require dirname(__DIR__).'/private/auth.php';
header('Cache-Control: no-store');
header("Content-Security-Policy: default-src 'self'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
header('X-Content-Type-Options: nosniff');
$error = '';
$ready = false;
$installed = false;
try {
    protected_transport();
    $config = faan_config();
    $db = database($config);
    $installed = owner_created($db);
    $ready = !$installed;
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST' && $ready) {
        installer($db, $config, $_POST);
        header('Location: ./', true, 303);
        exit;
    }
} catch (FaanError $e) {
    $error = $e->en;
} catch (Throwable) {
    $error = 'Check database credentials and import private/schema.sql before running setup.';
}
function h(string $text): string { return htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
?>
<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FAAN Logistics ERP setup</title><link rel="stylesheet" href="assets/styles.css">
<main><section class="card panel staff-login"><h1>FAAN ERP setup</h1>
<?php if ($error): ?><p class="error" role="alert"><?=h($error)?></p><?php endif ?>
<?php if ($installed): ?><p>Installation is complete.</p><a class="button primary" href="./">Open sign-in</a>
<?php elseif ($ready): ?>
<p class="subtitle">Create the owner account. Staff can use eight-digit PINs after setup.</p>
<form method="post">
<label class="field"><span>Setup key from config.php</span><input type="password" name="setup_key" required autocomplete="off"></label>
<label class="field"><span>Owner name</span><input name="name" maxlength="120" required></label>
<label class="field"><span>Owner username</span><input name="username" minlength="3" maxlength="32" required autocomplete="username"></label>
<label class="field"><span>Owner password</span><input type="password" name="password" minlength="15" maxlength="128" required autocomplete="new-password"></label>
<label class="field"><span>Confirm password</span><input type="password" name="confirm" minlength="15" maxlength="128" required autocomplete="new-password"></label>
<button class="button primary" type="submit">Create owner account</button>
</form>
<?php else: ?><p class="subtitle">Copy private/config.example.php to private/config.php, enter the database details, import the schema, then reload this page.</p><?php endif ?>
</section></main></html>
