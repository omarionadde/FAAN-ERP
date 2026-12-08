<?php
declare(strict_types=1);
ini_set('display_errors', '0');
require dirname(__DIR__).'/private/core.php';
require dirname(__DIR__).'/private/auth.php';
require dirname(__DIR__).'/private/verification.php';

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow, noarchive');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

$somali = ($_GET['lang'] ?? '') === 'so';
$t = static fn(string $so, string $en): string => $somali ? $so : $en;
$escape = static fn(string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
$money = static fn(int $cents): string => '$'.number_format($cents / 100, 2, '.', ',');
$reference = static fn(string $prefix, int $id): string => $prefix.str_pad((string)$id, 6, '0', STR_PAD_LEFT);
$token = $_GET['t'] ?? null;
$claim = null;
$record = null;
$state = 'invalid';
try {
    protected_transport();
    $claim = document_claim($token);
    if ($claim !== null) {
        $record = verified_document(database(faan_config()), ...$claim);
        if ($record !== null) $state = $record['voided_at'] === null ? 'verified' : 'cancelled';
    }
} catch (Throwable) {
    $state = 'unavailable';
}
http_response_code(match ($state) { 'invalid' => 404, 'unavailable' => 503, default => 200 });

$headings = [
    'verified' => $t('Dukumentiga waa la xaqiijiyey', 'Document verified'),
    'cancelled' => $t('Dukumentiga waa la buriyey', 'Document cancelled'),
    'invalid' => $t('Dukumenti sax ah lama helin', 'Document not verified'),
    'unavailable' => $t('Xaqiijintu hadda ma shaqaynayso', 'Verification temporarily unavailable'),
];
$title = $t('Xaqiijinta dukumentiga', 'Document verification');
$rows = [];
$paymentStatus = '';
$paymentClass = '';
if ($record !== null) {
    $rows[] = [$t('Invoice', 'Invoice'), $reference('INV-', (int)$record['invoice_id'])];
    if (isset($record['payment_id'])) $rows[] = [$t('Rasiid', 'Receipt'), $reference('RCT-', (int)$record['payment_id'])];
    if ($state === 'verified') {
        $total = (int)$record['total_cents'];
        $paid = (int)$record['paid_cents'];
        $discount = (int)$record['discount_cents'];
        $balance = $total - $paid;
        if (isset($record['payment_id'])) {
            $rows[] = [$t('Taariikhda lacag-bixinta', 'Payment date'), $record['paid_on']];
            $rows[] = [$t('Lacagta rasiidkan', 'Amount on this receipt'), $money((int)$record['receipt_cents'])];
        }
        $rows[] = [$t('Taariikhda invoice-ka', 'Invoice date'), $record['issue_date']];
        if ($discount > 0) {
            $label = $t('Qiimo-dhimis', 'Discount');
            if ($record['discount_basis_points'] !== null) $label .= ' ('.((int)$record['discount_basis_points'] / 100).'%)';
            $rows[] = [$t('Wadarta hoose', 'Subtotal'), $money($total + $discount)];
            $rows[] = [$label, '−'.$money($discount)];
        }
        $rows[] = [$t('Wadarta invoice-ka', 'Invoice total'), $money($total)];
        $rows[] = [$t('Wadarta la bixiyey', 'Total paid'), $money($paid)];
        $rows[] = [$t('Haraaga hadda', 'Current balance'), $money($balance)];
        $paymentStatus = $total === 0 ? $t('Lacag laguma laha', 'No payment due') : ($balance === 0 ? $t('Si buuxda ayaa loo bixiyey', 'Paid in full') :
            ($paid === 0 ? $t('Lama bixin', 'Unpaid') : $t('Qayb ayaa la bixiyey', 'Partially paid')));
        $paymentClass = $balance === 0 ? 'paid' : ($paid === 0 ? 'unpaid' : 'partial');
    }
}
$languageLink = '?'.http_build_query(['t'=>$claim !== null ? $token : null,'lang'=>$somali ? 'en' : 'so']);
?>
<!doctype html>
<html lang="<?= $somali ? 'so' : 'en' ?>">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <meta name="robots" content="noindex,nofollow,noarchive">
  <title><?= $escape($title) ?> · FAAN Logistics</title>
  <link rel="stylesheet" href="assets/verify.css">
</head>
<body>
  <main class="verify-card">
    <header>
      <img src="assets/faan-logistics.webp" width="1536" height="251" alt="FAAN Logistics">
      <a href="<?= $escape($languageLink) ?>" lang="<?= $somali ? 'en' : 'so' ?>" aria-label="<?= $somali ? 'English' : 'Soomaali' ?>"><?= $somali ? 'EN' : 'SO' ?></a>
    </header>
    <p class="verify-label"><?= $escape($title) ?></p>
    <h1 class="<?= $escape($state) ?>"><?= $escape($headings[$state]) ?></h1>
    <?php if ($state === 'verified'): ?>
      <p class="payment-status <?= $escape($paymentClass) ?>"><?= $escape($paymentStatus) ?></p>
      <p class="verify-copy"><?= $escape($t('Isbarbar dhig tixraacyada iyo lacagaha ku qoran dukumentigaaga. Haraagu wuxuu muujinayaa xogta hadda jirta.', 'Compare the references and amounts with your document. The balance reflects the latest payments.')) ?></p>
    <?php elseif ($state === 'cancelled'): ?>
      <p class="verify-copy"><?= $escape($t('Invoice-ka la xiriira dukumentigan waa la buriyey.', 'The invoice associated with this document was cancelled.')) ?></p>
    <?php elseif ($state === 'invalid'): ?>
      <p class="verify-copy"><?= $escape($t('Mar kale iskaann garee QR-ka ku qoran dukumentiga.', 'Scan the QR code on the document again.')) ?></p>
    <?php endif; ?>
    <?php if ($rows): ?>
      <dl>
        <?php foreach ($rows as [$label, $value]): ?>
          <div><dt><?= $escape($label) ?></dt><dd><?= $escape($value) ?></dd></div>
        <?php endforeach; ?>
      </dl>
    <?php endif; ?>
  </main>
</body>
</html>
