ALTER TABLE invoice_lines MODIFY COLUMN unit ENUM('kg','piece','service','flat') NOT NULL;
