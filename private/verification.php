<?php
declare(strict_types=1);

function document_token(int $invoiceId, ?int $paymentId = null): string {
    static $key = null;
    $key ??= hex2bin(runtime_secret());
    $reference = $paymentId === null ? 'i1.'.$invoiceId : 'r1.'.$invoiceId.'.'.$paymentId;
    $signature = hash_hmac('sha256', 'FAAN/document/'.$reference, $key, true);
    return $reference.'.'.rtrim(strtr(base64_encode($signature), '+/', '-_'), '=');
}

function document_claim(mixed $token): ?array {
    if (!is_string($token) || !preg_match('/\A(i1|r1)\.([1-9][0-9]{0,12})(?:\.([1-9][0-9]{0,12}))?\.[A-Za-z0-9_-]{43}\z/', $token, $parts, PREG_UNMATCHED_AS_NULL)) {
        return null;
    }
    $invoiceId = (int)$parts[2];
    $paymentId = $parts[3] === null ? null : (int)$parts[3];
    if (($parts[1] === 'r1') !== ($paymentId !== null) || !hash_equals(document_token($invoiceId, $paymentId), $token)) {
        return null;
    }
    return [$invoiceId, $paymentId];
}

function verified_document(PDO $db, int $invoiceId, ?int $paymentId): ?array {
    if ($paymentId === null) {
        return one($db, 'SELECT id AS invoice_id, issue_date, discount_cents, discount_basis_points, total_cents, paid_cents, voided_at
            FROM invoices WHERE id=?', [$invoiceId]);
    }
    return one($db, 'SELECT i.id AS invoice_id, i.issue_date, i.discount_cents, i.discount_basis_points, i.total_cents, i.paid_cents, i.voided_at,
        p.id AS payment_id, p.paid_on, p.amount_cents AS receipt_cents
        FROM invoices i JOIN payments p ON p.invoice_id=i.id WHERE i.id=? AND p.id=?', [$invoiceId, $paymentId]);
}
