import { qrcodegen } from './qrcodegen.js';

let language = 'en';
try {
  if (localStorage.getItem('faan-language') === 'so') language = 'so';
} catch {}

function t(somali, english) {
  return language === 'en' ? english : somali;
}

function storeLanguage(next) {
  language = next;
  try { localStorage.setItem('faan-language', next); } catch {}
}

const sheetNamespace = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationshipNamespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationshipNamespace = 'http://schemas.openxmlformats.org/package/2006/relationships';
const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function xml(value) {
  return escape(String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''));
}

function sheetXml(sheet) {
  const columns = sheet.headers.length;
  const last = String.fromCharCode(64 + columns);
  const layout = [
    { values: ['FAAN Logistics · ' + sheet.title], style: 1 },
    { values: [sheet.period], style: 2 },
    { values: sheet.headers, style: 3 },
    ...sheet.rows.map(values => ({ values, style: 0 })),
  ];
  const rows = layout.map(({ values, style }, rowIndex) => {
    const row = rowIndex + 1;
    const height = row === 1 ? ' ht="29" customHeight="1"' : row === 3 ? ' ht="24" customHeight="1"' : '';
    const cells = values.map((value, column) => {
      const isMoney = !style && sheet.moneyColumns.includes(column) && !(sheet.countRows || []).includes(rowIndex - 3) && typeof value === 'number';
      const cellStyle = isMoney ? 4 : style;
      const address = String.fromCharCode(65 + column) + row;
      return typeof value === 'number'
        ? `<c r="${address}" s="${cellStyle}"><v>${value}</v></c>`
        : `<c r="${address}" s="${cellStyle}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
    }).join('');
    return `<row r="${row}"${height}>${cells}</row>`;
  }).join('');
  return xmlHead + `<worksheet xmlns="${sheetNamespace}">
    <dimension ref="A1:${last}${layout.length}"/>
    <sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
    <cols><col min="1" max="1" width="37" customWidth="1"/><col min="2" max="${columns}" width="22" customWidth="1"/></cols>
    <sheetData>${rows}</sheetData>
    <mergeCells count="2"><mergeCell ref="A1:${last}1"/><mergeCell ref="A2:${last}2"/></mergeCells>
    <pageMargins left="0.35" right="0.35" top="0.55" bottom="0.55" header="0.3" footer="0.3"/>
    <pageSetup paperSize="9" orientation="landscape"/>
    <headerFooter><oddFooter>&amp;LFAAN Logistics&amp;R&amp;P / &amp;N</oddFooter></headerFooter>
  </worksheet>`;
}

const workbookStyles = xmlHead + `<styleSheet xmlns="${sheetNamespace}">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/></numFmts>
  <fonts count="4">
    <font><sz val="11"/><color rgb="FF172B43"/><name val="Calibri"/></font>
    <font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><sz val="10"/><color rgb="FF445E76"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF142943"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF226BB0"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function makeWorkbook(sheets) {
  const overrides = sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('');
  const sheetEntries = sheets.map((sheet, index) => `<sheet name="${xml(sheet.title)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('');
  const sheetLinks = sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="${relationshipNamespace}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('');
  const files = {
    '[Content_Types].xml': xmlHead + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${overrides}</Types>`,
    '_rels/.rels': xmlHead + `<Relationships xmlns="${packageRelationshipNamespace}">
      <Relationship Id="rId1" Type="${relationshipNamespace}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': xmlHead + `<workbook xmlns="${sheetNamespace}" xmlns:r="${relationshipNamespace}"><sheets>${sheetEntries}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': xmlHead + `<Relationships xmlns="${packageRelationshipNamespace}">
      ${sheetLinks}<Relationship Id="rIdStyles" Type="${relationshipNamespace}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': workbookStyles,
  };
  sheets.forEach((sheet, index) => { files['xl/worksheets/sheet' + (index + 1) + '.xml'] = sheetXml(sheet); });
  return zipXml(files);
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value & 1 ? 0xedb88320 : 0) ^ (value >>> 1);
  return value;
});

function zipXml(files) {
  const encode = new TextEncoder();
  const entries = Object.entries(files);
  const blocks = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  for (const [name, xmlText] of entries) {
    const nameBytes = encode.encode(name);
    const data = encode.encode(xmlText);
    let crc = 0xffffffff;
    for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    crc = (crc ^ 0xffffffff) >>> 0;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 0x21, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    blocks.push(local.buffer, nameBytes, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(14, 0x21, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, nameBytes.length, true);
    entry.setUint32(42, offset, true);
    directory.push(entry.buffer, nameBytes);
    offset += 30 + nameBytes.length + data.length;
    directorySize += 46 + nameBytes.length;
  }
  const footer = new DataView(new ArrayBuffer(22));
  footer.setUint32(0, 0x06054b50, true);
  footer.setUint16(8, entries.length, true);
  footer.setUint16(10, entries.length, true);
  footer.setUint32(12, directorySize, true);
  footer.setUint32(16, offset, true);
  return new Blob([...blocks, ...directory, footer.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const roles = {
  admin: ['Maamule', 'Administrator', 'Maamula iibka, kaydka, gaarsiinta, xisaabta iyo shaqaalaha.', 'Manages sales, stock, deliveries, finance and staff.'],
  sales: ['Iibka', 'Sales', 'Sameeya invoice, qoro lacagta bilowga ah, maamula gaarsiinta.', 'Creates invoices, records initial payments and manages deliveries.'],
  accountant: ['Xisaabiye', 'Accountant', 'Maamula lacagaha dambe, kaydka, kharashyada iyo warbixinnada.', 'Manages later payments, inventory, expenses and reports.'],
  viewer: ['Akhriste', 'Viewer', 'Arka invoice-yada, liiska iibka iyo macaamiisha oo keliya.', 'Views invoices, the catalog and customer records.'],
};

function roleLabel(role) {
  return t(roles[role][0], roles[role][1]);
}

function staffPage(data) {
  main.innerHTML = pageHead(t('Shaqaalaha', 'Staff users'),
    t('Shaqaale kasta u samee magac isticmaale, PIN iyo door.', 'Create a username, PIN and role for each staff member.'),
    `<button class="button primary" type="button" id="add-staff">＋ ${t('Ku dar shaqaale', 'Add staff')}</button>`) + `
    <section class="card panel staff-hint">
      <h2>${t('Sida shaqaaluhu u galo', 'How staff sign in')}</h2>
      <p class="subtitle">${t('Shaqaaluhu wuxuu isticmaalaa magaca isticmaalaha iyo PIN-ka 8 lambar ah ee aad u samaysay.', 'Staff use the username and eight-digit PIN you set for them.')}</p>
    </section>
    <section class="card">
      ${data.users.length ? `<div class="table-scroll" tabindex="0"><table><thead><tr>
        <th scope="col">${t('Shaqaale', 'Staff member')}</th><th scope="col">${t("Magaca isticmaalaha","Username")}</th><th scope="col">${t('Door', 'Role')}</th>
        <th scope="col">${t('Xaaladda', 'Status')}</th><th scope="col">${t('Maamul', 'Actions')}</th>
      </tr></thead><tbody>${data.users.map((person, index) => `<tr>
        <td><strong>${escape(person.name)}</strong></td><td>${escape(person.username || "—")}${person.local_pin ? "" : `<span class="meta">${t("PIN u samee","Set PIN")}</span>`}</td><td>${roleLabel(person.role)}</td>
        <td><span class="tag ${person.active ? 'paid' : 'unpaid'}">${person.active ? t('Firfircoon', 'Active') : t('Xiran', 'Disabled')}</span></td>
        <td>${(!data.signed_in_username || person.username !== data.signed_in_username) && (data.owner || person.role !== 'admin')
          ? `<button class="button secondary compact" type="button" data-staff="${index}">${t('Wax ka beddel', 'Edit')}</button>` : '—'}</td>
      </tr>`).join('')}</tbody></table></div>`
      : empty(t('Weli shaqaale lama darin', 'No staff users yet'), t('Akoonka milkiiluhu wuxuu leeyahay maamulka guud.', 'The owner account has full administrative access.'))}
    </section>
    <section class="card panel role-guide">
      <h2>${t('Doorarka iyo awoodahooda', 'Roles and permissions')}</h2>
      <dl>${Object.entries(roles).map(([role, details]) => `<div><dt>${roleLabel(role)}</dt><dd>${t(details[2], details[3])}</dd></div>`).join('')}</dl>
    </section>`;
  document.querySelector('#add-staff').addEventListener('click', () => staffDialog(data.owner));
  main.querySelectorAll('[data-staff]').forEach(button => {
    button.addEventListener('click', () => staffDialog(data.owner, data.users[Number(button.dataset.staff)]));
  });
}

function staffDialog(owner, person = {}) {
  const options = Object.keys(roles).filter(role => role !== 'admin' || owner).map(role => `
    <option value="${role}" ${role === (person.role || 'sales') ? 'selected' : ''}>${roleLabel(role)}</option>`).join('');
  const form = actionDialog(person.id ? t('Wax ka beddel shaqaalaha', 'Edit staff member') : t('Ku dar shaqaale', 'Add staff'), `
    <div class="fields">
      <label class="field wide"><span>${t('Magaca shaqaalaha', 'Staff name')}</span><input name="name" maxlength="120" value="${escape(person.name)}" required autofocus></label>
      <div class="field wide"><label for="new-staff-username">${t('Magaca isticmaalaha', 'Username')}</label>
        <input id="new-staff-username" name="username" type="text" minlength="3" maxlength="32" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="username-guidance" value="${escape(person.username)}" required>
        <small id="username-guidance">${t('3 ilaa 32 xaraf. Tusaale: abdi.sales', '3–32 characters. Example: abdi.sales')}</small></div>
      <div class="field wide"><label for="new-staff-password">${person.local_pin ? t('PIN cusub (ikhtiyaari)', 'New PIN (optional)') : 'PIN'}</label>
        <div class="password-field"><input id="new-staff-password" name="password" type="password" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" autocomplete="new-password" aria-describedby="password-guidance" ${person.local_pin ? '' : 'required'}>
        <button class="button secondary compact" id="staff-generate" type="button">${t('Samee fure', 'Generate')}</button></div>
        <small id="password-guidance">${t('Geli 8 lambar.', 'Enter 8 digits.')}</small></div>
      <label class="field"><span>${t('Door', 'Role')}</span><select name="role">${options}</select></label>
      <label class="field"><span>${t('Xaaladda', 'Status')}</span><select name="active"><option value="on">${t('Firfircoon', 'Active')}</option>
        <option value="off" ${person.active === 0 ? 'selected' : ''}>${t('Xiran', 'Disabled')}</option></select></label>
    </div>`, t('Kaydi', 'Save'), async body => {
    await api('users', { ...body, id: person.id, active: body.active === 'on' });
    return () => { notify(t('Akoonka shaqaalaha waa la kaydiyay.', 'Staff account saved.')); render(); };
  });
  form.querySelector('#staff-generate').addEventListener('click', () => {
    const word = new Uint32Array(1);
    do { crypto.getRandomValues(word); } while (word[0] >= 4200000000);
    const password = String(word[0] % 100000000).padStart(8, '0');
    const input = form.elements.password;
    input.type = 'text';
    input.value = password;
    input.focus();
    input.select();
  });
}


function gridTable(headers, rows, emptyCopy) {
  if (!rows.length) return `<p class="report-empty">${emptyCopy}</p>`;
  return `<div class="table-scroll" tabindex="0"><table><thead><tr>
    ${headers.map((label, index) => `<th scope="col" class="${index ? 'numeric' : ''}">${label}</th>`).join('')}
    </tr></thead><tbody>${rows.map(columns => `<tr>${columns.map((cell, index) => `<td class="${index ? 'numeric' : ''}">${escape(cell)}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>`;
}

function reportTables(data) {
  return {
    daily: {
      headers: [t('Taariikh', 'Date'), t('Invoice-yada', 'Invoices'), t('Iibka (USD)', 'Sales (USD)'), t('Lacag la helay (USD)', 'Collections (USD)')],
      rows: data.daily.map(day => [dateLabel(day.day), day.invoice_count, money(day.sales_cents), money(day.paid_cents)]),
    },
    methods: {
      headers: [t('Habka bixinta', 'Payment method'), t('Lacag-bixinno', 'Payments'), t('Lacag la helay (USD)', 'Collections (USD)')],
      rows: data.methods.map(method => [t(...methods[method.method]), method.payment_count, money(method.paid_cents)]),
    },
    items: {
      headers: [t('Badeecad / adeeg', 'Product / service'), t('Qaddar', 'Quantity'), t('Ka hor qiimo-dhimista (USD)', 'Before discounts (USD)')],
      rows: data.items.map(item => [invoiceLineName(item), item.unit === 'flat' ? '—' :
        number.format(item.quantity_milli / 1000) + ' ' + t(...units[item.unit]), money(item.sales_cents)]),
    },
  };
}

function reportMetrics(data) {
  return [
    [t('Iibka (USD)', 'Sales (USD)'), money(data.sales_cents), t('Invoice-yada muddada la doortay', 'Invoices issued in this period')],
    [t('Lacag la helay (USD)', 'Collections (USD)'), money(data.paid_cents), t('Lacagaha la qabtay muddadan', 'Payments received in this period')],
    [t('Haraaga (USD)', 'Outstanding (USD)'), money(data.due_cents), t('Haraaga maanta ee invoice-yada muddadan', 'Current balance of invoices issued in this period')],
    [t('Invoice-yada', 'Invoices'), number.format(data.invoice_count), number.format(data.settled_count) + ' ' + t('si buuxda loo bixiyay', 'paid in full')],
  ];
}

function reportRange(period) {
  const to = today();
  if (period === 'daily') return { from: to, to };
  if (period === 'weekly') {
    const date = new Date(to + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    return { from: date.toISOString().slice(0, 10), to };
  }
  return { from: to.slice(0, 7) + '-01', to };
}

function reportExcel(data) {
  const tables = reportTables(data);
  const period = dateLabel(data.from) + ' – ' + dateLabel(data.to);
  const workbook = makeWorkbook([
    { title: t('Guudmar', 'Summary'), period, headers: [t('Qayb', 'Metric'), t('Qiime', 'Value')], moneyColumns: [1], countRows: [3, 4],
      rows: [
        [t('Iibka', 'Sales'), data.sales_cents / 100],
        [t('Lacag la helay', 'Collections'), data.paid_cents / 100],
        [t('Haraaga maanta', 'Current outstanding'), data.due_cents / 100],
        [t('Invoice-yada', 'Invoices'), data.invoice_count],
        [t('Invoice-yada la wada bixiyay', 'Invoices paid in full'), data.settled_count],
        [t('Qiimo-dhimisyada', 'Discounts'), (data.discount_cents ?? 0) / 100],
      ] },
    { title: t('Maalinle', 'Daily activity'), period, headers: tables.daily.headers, moneyColumns: [2, 3],
      rows: data.daily.map(row => [row.day, row.invoice_count, row.sales_cents / 100, row.paid_cents / 100]) },
    { title: t('Hababka bixinta', 'Payment methods'), period, headers: tables.methods.headers, moneyColumns: [2],
      rows: data.methods.map(row => [t(...methods[row.method]), row.payment_count, row.paid_cents / 100]) },
    { title: t('Iibka ugu badan', 'Top items'), period,
      headers: [t('Badeecad / adeeg', 'Product / service'), t('Qaddar', 'Quantity'), t('Halbeeg', 'Unit'), t('Ka hor qiimo-dhimista (USD)', 'Before discounts (USD)')],
      moneyColumns: [3],
      rows: data.items.map(row => [invoiceLineName(row), row.unit === 'flat' ? '' : row.quantity_milli / 1000,
        row.unit === 'flat' ? '' : t(...units[row.unit]), row.sales_cents / 100]) },
    { title: t('Faa’iidada iyo khasaaraha', 'Profit and loss'), period,
      headers: [t('Qayb', 'Metric'), t('Qiime', 'Value')], moneyColumns: [1], countRows: [8],
      rows: [...financeRows(data).map(([label, cents]) => [label, cents / 100]),
        [t('Safafka kharashku ka maqan yahay', 'Lines missing direct costs'), data.missing_costs]] },
  ]);
  const url = URL.createObjectURL(workbook);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'FAAN-Report-' + data.from + '_' + data.to + '.xlsx';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function reportsPage(data) {
  const max = today();
  main.innerHTML = pageHead(t('Warbixinnada', 'Reports'),
    t('Isbarbar dhig iibka, lacagaha la helay iyo haraaga.', 'Review sales, collections and outstanding balances.'), `
    <button class="button secondary" type="button" id="print-report">${t('Daabac ama PDF', 'Print or save PDF')}</button>
    <button class="button primary" type="button" id="export-report">${t('Soo dejiso Excel', 'Download Excel')}</button>`) + `
    <section class="card panel no-print report-controls">
      <div class="period-buttons" role="group" aria-label="${t('Muddada warbixinta', 'Report period')}">
        <button class="button secondary compact" type="button" data-period="daily">${t('Maalinle', 'Daily')}</button>
        <button class="button secondary compact" type="button" data-period="weekly">${t('Toddobaadle', 'Weekly')}</button>
        <button class="button secondary compact" type="button" data-period="monthly">${t('Bille', 'Monthly')}</button>
      </div>
    <form class="report-filter" id="report-filter">
      <label class="field"><span>${t('Bilow', 'From')}</span><input name="from" type="date" min="1900-01-01" max="${max}" value="${data.from}" required></label>
      <label class="field"><span>${t('Dhammaad', 'To')}</span><input name="to" type="date" min="1900-01-01" max="${max}" value="${data.to}" required></label>
      <button class="button secondary" type="submit">${t('Soo saar warbixinta', 'Run report')}</button>
    </form></section>
    <p class="error no-print" id="report-error" role="alert" hidden></p>
    <div id="report-content" aria-live="polite"></div>`;
  const content = document.querySelector('#report-content');
  const form = document.querySelector('#report-filter');
  const choices = [...main.querySelectorAll('[data-period]')];
  let selectedPeriod = flow.reportPeriod || 'monthly';
  let current = data;
  function display(value) {
    current = value;
    for (const choice of choices) choice.setAttribute('aria-pressed', String(choice.dataset.period === selectedPeriod));
    content.innerHTML = reportPaper(value, selectedPeriod);
  }
  document.querySelector('#print-report').addEventListener('click', () => window.print());
  document.querySelector('#export-report').addEventListener('click', () => reportExcel(current));
  async function loadReport(range, period) {
    const button = form.querySelector('button');
    const error = document.querySelector('#report-error');
    button.disabled = true;
    choices.forEach(choice => { choice.disabled = true; });
    error.hidden = true;
    try {
      const updated = await api('reports?' + new URLSearchParams(range));
      if (!content.isConnected) return;
      flow.reportQuery = { from: updated.from, to: updated.to };
      selectedPeriod = flow.reportPeriod = period;
      form.elements.from.value = updated.from;
      form.elements.to.value = updated.to;
      display(updated);
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      button.disabled = false;
      choices.forEach(choice => { choice.disabled = false; });
    }
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    loadReport(new FormData(form), 'custom');
  });
  choices.forEach(choice => choice.addEventListener('click', () => {
    loadReport(reportRange(choice.dataset.period), choice.dataset.period);
  }));
  display(data);
}

function staffLoginPage() {
  document.querySelector('.shell').setAttribute('data-locked', '');
  document.querySelector('#breadcrumb').textContent = t('Gelitaanka nidaamka', 'Sign in to FAAN ERP');
  document.title = t('Gelitaanka nidaamka', 'Sign in to FAAN ERP') + ' · FAAN Logistics ERP';
  main.innerHTML = `<section class="staff-login card">
    ${faanLogo('login-logo')}
    <h1>${t('Gelitaanka nidaamka', 'Sign in to FAAN ERP')}</h1>
    <p class="subtitle">${t('Shaqaaluhu waxay isticmaalaan PIN-ka 8 lambar ah. Milkiiluhu wuxuu isticmaalaa furihiisa.', 'Staff use their eight-digit PIN. The owner uses the password set at installation.')}</p>
    <form id="staff-login">
      <label class="field"><span>${t('Magaca isticmaalaha', 'Username')}</span><input name="username" autocomplete="username" autocapitalize="none" maxlength="32" spellcheck="false" required></label>
      <label class="field"><span>${t("Fure ama PIN", "Password or PIN")}</span><input name="password" type="password" autocomplete="current-password" maxlength="128" required></label>
      <p class="error" role="alert" hidden></p>
      <button class="button primary" type="submit">${t('Gal', 'Sign in')}</button>
    </form>
  </section>`;
  const form = document.querySelector('#staff-login');
  form.elements.username.focus();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    const error = form.querySelector('.error');
    button.disabled = true;
    error.hidden = true;
    try {
      await api('staff-login', Object.fromEntries(new FormData(form)));
      if (form.isConnected) render();
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
}

const expenseLabels = {
  transport: ['Gaadiid', 'Transport'], wages: ['Mushahar', 'Wages'], packaging: ['Baakad', 'Packaging'],
  rent: ['Kiro', 'Rent'], utilities: ['Adeegyada goobta', 'Utilities'], other: ['Kale', 'Other'],
};
const deliveryLabels = {
  pending: ['Sugaya', 'Pending'], in_transit: ['Waddada ku jira', 'In transit'],
  delivered: ['La geeyay', 'Delivered'], cancelled: ['La joojiyay', 'Cancelled'],
};
const movementLabels = { purchase: ['Kayd la geliyay', 'Stock in'], waste: ['Khasaaro', 'Waste'], sale: ['Iib', 'Sale'] };

function faanLogo(className = '') {
  return `<span class="logo-frame ${className}"><img src="assets/faan-logistics.webp" alt="FAAN Logistics" width="1536" height="251"></span>`;
}

function renderTable(columns, rows, message) {
  if (!rows.length) return `<p class="report-empty">${message}</p>`;
  return `<div class="table-scroll" tabindex="0"><table><thead><tr>
    ${columns.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(cells => `<tr>${cells.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
}

function invoiceLink(id) {
  return `<a class="link" href="#invoice/${id}">${reference(id)}</a>`;
}

function opDate(date) {
  return date ? dateLabel(date) : '—';
}

function menuOptions(values, selected) {
  return Object.entries(values).map(([key, labels]) => `<option value="${key}" ${key === selected ? 'selected' : ''}>${t(...labels)}</option>`).join('');
}

function saving(message, after = render) {
  return () => { notify(message); after(); };
}

function stockQuantity(amount, unit) {
  return number.format(amount / 1000) + ' ' + t(...units[unit]);
}

function stockPage(data) {
  const canManage = allowed('stock.manage');
  const canSeeCosts = allowed('finance.manage');
  const counts = data.products.filter(product => product.quantity_milli !== null);
  main.innerHTML = pageHead(t('Kaydka', 'Stock'),
    t('Kaydka miisaanka iyo kaydka xabbaha si gaar ah ayaa loo xisaabiyaa.', 'Stock by weight and by count is tracked separately.'),
    allowed('catalog.manage') ? `<a href="#liiska" class="button secondary">${t('Maamul liiska iibka', 'Manage catalog')}</a>` : '') + `
    <section class="card operations-card">
      <div class="card-head">
        <div><h2>${t('Badeecadaha', 'Products')}</h2><p>${t('Marka kayd la geliyo, invoice-ka badeecadda iyo halbeeggaas ayaa kaydka ka jaraya.', 'After stock is added, invoices for the same product and unit deduct it automatically.')}</p></div>
        ${canSeeCosts ? `<strong class="kpi-value">${money(counts.reduce((sum, item) => sum + item.value_cents, 0))}<small>${t('Qiimaha kaydka', 'Stock value')}</small></strong>` : ''}
      </div>
      ${renderTable([t('Badeecad', 'Product'), t('Halbeeg', 'Unit'), t('Kaydka yaalla', 'On hand'),
        ...(canSeeCosts ? [t('Qiimaha kaydka', 'Stock value')] : []), ...(canManage ? [t('Hawl', 'Action')] : [])],
        data.products.map(item => [
          escape(item.name), t(...units[item.unit]), item.quantity_milli === null ? t('Weli lama bilaabin', 'Untracked') : stockQuantity(item.quantity_milli, item.unit),
          ...(canSeeCosts ? [item.value_cents === null ? '—' : money(item.value_cents)] : []),
          ...(canManage ? [`<button class="button secondary compact" type="button" data-stock="${item.id}" data-move="purchase">${t('Geli kayd', 'Stock in')}</button>
            ${item.quantity_milli > 0 ? `<button class="button secondary compact" type="button" data-stock="${item.id}" data-move="waste">${t('Qor khasaaro', 'Record waste')}</button>` : ''}`] : []),
        ]), t('Abuur badeecad qaybta Liiska iibka si aad kayd ugu bilowdo.', 'Add a product in the catalog to start tracking its stock.'))}
    </section>
    <section class="card operations-card">
      <div class="card-head"><h2>${t('Dhaqdhaqaaqii u dambeeyay', 'Recent movements')}</h2></div>
      ${renderTable([t('Taariikh', 'Date'), t('Badeecad', 'Product'), t('Nooc', 'Type'), t('Qaddar', 'Quantity'),
        ...(canSeeCosts ? [t('Kharash', 'Cost')] : []), t('Tixraac', 'Reference')],
        data.movements.map(move => [opDate(move.occurred_on), escape(move.name), move.reverses_movement_id ? t('Iib la celiyay', 'Sale reversed') : t(...movementLabels[move.movement]),
          (move.movement === 'purchase' ? '+ ' : '− ') + stockQuantity(move.quantity_milli, move.unit),
          ...(canSeeCosts ? [money(move.cost_cents)] : []), move.invoice_id ? invoiceLink(move.invoice_id) : escape(move.note || '—')]),
        t('Weli dhaqdhaqaaq kayd lama diiwaangelin.', 'No stock movements have been recorded.'))}
    </section>`;
  main.querySelectorAll('[data-stock]').forEach(button => {
    button.addEventListener('click', () => stockDialog(data.products.find(item => item.id === Number(button.dataset.stock)), button.dataset.move));
  });
}

function stockDialog(item, movement) {
  const isPurchase = movement === 'purchase';
  const key = crypto.randomUUID();
  actionDialog(isPurchase ? t('Geli kayd', 'Stock in') : t('Qor khasaaraha kaydka', 'Record stock waste'), `
    <p class="subtitle">${escape(item.name)} · ${t(...units[item.unit])}${item.quantity_milli !== null ? ' · ' + stockQuantity(item.quantity_milli, item.unit) : ''}</p>
    <div class="fields">
      <label class="field ${isPurchase ? '' : 'wide'}"><span>${t('Qaddarka', 'Quantity')}</span><input name="quantity" maxlength="12" inputmode="${item.unit === 'kg' ? 'decimal' : 'numeric'}" required autofocus></label>
      ${isPurchase ? `<label class="field"><span>${t('Kharashka halbeegga ($)', 'Cost per unit ($)')}</span><input name="unit_cost" maxlength="12" inputmode="decimal" required></label>` : ''}
      <label class="field wide"><span>${isPurchase ? t('Faahfaahin', 'Notes') : t('Sababta khasaaraha', 'Reason for waste')}</span>
        <textarea name="note" rows="2" maxlength="250" ${isPurchase ? '' : 'required'}></textarea></label>
    </div>`, t('Kaydi', 'Save'), async body => {
    await api('stock', { ...body, catalog_id: item.id, movement, request_id: key,
      quantity: asDecimal(body.quantity), unit_cost: asDecimal(body.unit_cost || '') });
    return saving(t('Dhaqdhaqaaqa kaydka waa la kaydiyay.', 'Stock movement saved.'));
  });
}

function expensesPage(data) {
  const paid = data.expenses.filter(entry => !entry.voided_at).reduce((sum, entry) => sum + entry.amount_cents, 0);
  main.innerHTML = pageHead(t('Kharashyada', 'Expenses'), t('Diiwaangeli kharashka hawlgalka ee ku jira warbixinta faa’iidada.', 'Record operating expenses that flow into the profit report.'),
    `<a class="button secondary" href="#expenses-print?from=${data.from}&to=${data.to}">${t('Daabac warbixinta', 'Print expense report')}</a>
    <button class="button primary" type="button" id="expense-new">${t('Ku dar kharash', 'Add expense')}</button>`) + `
    <form id="expense-filter" class="card panel report-filter operations-filter">
      <label class="field"><span>${t('Bilow', 'From')}</span><input name="from" type="date" value="${data.from}" required></label>
      <label class="field"><span>${t('Dhammaad', 'To')}</span><input name="to" type="date" value="${data.to}" required></label>
      <button class="button secondary" type="submit">${t('Shaandhee', 'Filter')}</button>
      <p class="error" role="alert" hidden></p>
    </form>
    <section class="card operations-card">
      <div class="card-head"><h2>${t('Diiwaanka kharashka', 'Expense register')}</h2><strong class="kpi-value">${money(paid)}<small>${t('Wadarta muddadan', 'Period total')}</small></strong></div>
      ${renderTable([t('Taariikh', 'Date'), t('Faahfaahin', 'Description'), t('Qayb', 'Category'), t('Qaddar', 'Amount'), t('Xaalad', 'Status'), t('Warqad', 'Voucher')],
        data.expenses.map(entry => [opDate(entry.occurred_on), escape(entry.description), t(...expenseLabels[entry.category]), money(entry.amount_cents),
          entry.voided_at ? `<span class="tag unpaid" title="${escape(entry.void_reason)}">${t('La buriyay', 'Voided')}</span>`
          : `<button type="button" class="button secondary compact" data-void="${entry.id}">${t('Buri', 'Void')}</button>`,
          `<a class="button secondary compact" href="#expense-voucher/${entry.id}">${t('Daabac', 'Print')}</a>`]),
        t('Muddadan kharash lama diiwaangelin.', 'No expenses were recorded for this period.'))}
    </section>`;
  document.querySelector('#expense-new').addEventListener('click', () => expenseDialog());
  main.querySelectorAll('[data-void]').forEach(button => button.addEventListener('click', () => expenseVoidDialog(Number(button.dataset.void))));
  const form = document.querySelector('#expense-filter');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const error = form.querySelector('.error');
    const button = form.querySelector('button');
    const params = Object.fromEntries(new FormData(form));
    error.hidden = true;
    button.disabled = true;
    try {
      const records = await api('expenses?' + new URLSearchParams(params));
      if (!form.isConnected) return;
      flow.expenseQuery = params;
      expensesPage(records);
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
}

function expenseDialog() {
  const key = crypto.randomUUID();
  const current = today();
  actionDialog(t('Ku dar kharash', 'Add expense'), `<div class="fields">
    <label class="field wide"><span>${t('Faahfaahinta', 'Description')}</span><input name="description" maxlength="250" required autofocus></label>
    <label class="field"><span>${t('Qayb', 'Category')}</span><select name="category">${menuOptions(expenseLabels)}</select></label>
    <label class="field"><span>${t('Qaddar ($)', 'Amount ($)')}</span><input name="amount" inputmode="decimal" maxlength="12" required></label>
    <label class="field wide"><span>${t('Taariikhda kharashka', 'Expense date')}</span><input name="occurred_on" type="date" max="${current}" value="${current}" required></label>
  </div>`, t('Kaydi', 'Save'), async body => {
    await api('expenses', { ...body, amount: asDecimal(body.amount), request_id: key });
    return saving(t('Kharashka waa la kaydiyay.', 'Expense recorded.'));
  });
}

function expenseVoidDialog(id) {
  actionDialog(t('Buri kharashka', 'Void expense'), `<p class="subtitle">
      ${t('Diiwaanka waa la haynayaa, qaddarkana waxaa laga saarayaa warbixinta kharashka.', 'The entry stays in the register and its amount is excluded from expense reports.')}</p>
    <label class="field"><span>${t('Sababta', 'Reason')}</span><textarea name="reason" rows="2" maxlength="250" required autofocus></textarea></label>`,
    t('Buri kharashka', 'Void expense'), async body => {
      await api('expenses/' + id + '/void', body);
      return saving(t('Kharashka waa la buriyay.', 'Expense voided.'));
    }, 'danger');
}

function debtGroup(days) {
  if (days === null) return 'undated';
  if (days <= 0) return 'current';
  if (days <= 30) return 'short';
  if (days <= 60) return 'medium';
  if (days <= 90) return 'long';
  return 'older';
}

function debtPage(data) {
  const bands = {
    all: [t('Dhammaan', 'All'), data.invoices],
    current: [t('Waqtigii bixintu ma dhaafin', 'Not overdue'), []],
    short: [t('1–30 maalmood', '1–30 days'), []],
    medium: [t('31–60 maalmood', '31–60 days'), []],
    long: [t('61–90 maalmood', '61–90 days'), []],
    older: [t('90 maalmood ka badan', 'Over 90 days'), []],
    undated: [t('Maalin bixin ma leh', 'No due date'), []],
  };
  data.invoices.forEach(row => bands[debtGroup(row.days_overdue)][1].push(row));
  main.innerHTML = pageHead(t('Deymaha', 'Receivables'), t('Eeg haraaga furan iyo inta maalmood ee bixintu dhaaftay.', 'Review outstanding balances and how long each invoice has been overdue.')) + `
    <section class="aging-overview" aria-label="${t('Da’da deymaha', 'Receivable aging')}">
      ${Object.entries(bands).filter(([key]) => key !== 'all').map(([, [label, rows]]) => `<article class="card metric">
        <div class="metric-label">${label}</div><strong>${money(rows.reduce((sum, row) => sum + row.due_cents, 0))}</strong>
        <small>${rows.length} ${t('invoice oo furan', 'open invoices')}</small></article>`).join('')}
    </section>
    <section class="card operations-card">
      <div class="card-head"><div><h2>${t('Invoice-yada furan', 'Open invoices')}</h2><p>${opDate(data.today)}</p></div>
      <strong class="kpi-value">${money(data.invoices.reduce((sum, row) => sum + row.due_cents, 0))}<small>${t('Haraaga guud', 'Total outstanding')}</small></strong></div>
      <div class="tools"><select id="aging-filter" aria-label="${t('Shaandhee da’da deymaha', 'Filter receivable aging')}">${Object.entries(bands).map(([key, [label]]) =>
        `<option value="${key}">${label}</option>`).join('')}</select></div>
      <div id="aging-table"></div>
    </section>`;
  const group = document.querySelector('#aging-filter');
  function fill() {
    document.querySelector('#aging-table').innerHTML = renderTable(
      [t('Invoice', 'Invoice'), t('Macmiil', 'Customer'), t('Maalinta bixinta', 'Due date'), t('Maalmo dhaafay', 'Days overdue'), t('Haraaga', 'Balance')],
      bands[group.value][1].map(row => [invoiceLink(row.id), escape(row.customer), opDate(row.due_on),
        row.days_overdue === null ? '—' : String(Math.max(0, row.days_overdue)), money(row.due_cents)]),
      t('Qaybtan invoice furan kuma jiro.', 'No open invoices in this group.'));
  }
  group.addEventListener('change', fill);
  fill();
}

function deliveryPage(data) {
  main.innerHTML = pageHead(t('Gaarsiinta', 'Deliveries'),
    t('La soco dirista, darawalka iyo cidda guddoontay.', 'Track dispatch, the driver and who received each delivery.'),
    allowed('delivery.manage') ? `<a class="button secondary" href="#invoice-yada">${t('Ka fur invoice', 'Open an invoice')}</a>` : '') + `
    <section class="card operations-card">
      <div class="tools"><select id="delivery-filter" aria-label="${t('Xaaladda gaarsiinta', 'Delivery status')}">
        <option value="">${t('Dhammaan xaaladaha', 'All statuses')}</option>${menuOptions(deliveryLabels)}
      </select></div><div id="delivery-table"></div>
    </section>`;
  const filter = document.querySelector('#delivery-filter');
  function fill() {
    const rows = data.filter(item => !filter.value || item.status === filter.value);
    document.querySelector('#delivery-table').innerHTML = renderTable(
      [t('Invoice', 'Invoice'), t('Macmiil', 'Customer'), t('Goobta', 'Destination'), t('Darawal', 'Driver'), t('Taariikh', 'Date'), t('Xaalad', 'Status')],
      rows.map(item => [`<a class="link" href="#gaarsiin/${item.invoice_id}">${reference(item.invoice_id)}</a>`,
        escape(item.customer), escape(item.destination), escape(item.driver || '—'), opDate(item.scheduled_on),
        `<span class="tag ${item.status === 'delivered' ? 'paid' : item.status === 'cancelled' ? 'unpaid' : 'partial'}">${t(...deliveryLabels[item.status])}</span>`]),
      t('Ka fur invoice si aad gaarsiin ugu darto.', 'Open an invoice to add a delivery.'));
  }
  filter.addEventListener('change', fill);
  fill();
}

function deliveryDetailPage(data) {
  const { invoice, delivery } = data;
  const item = delivery || { status: 'pending' };
  const edit = allowed('delivery.manage');
  const lock = edit ? '' : 'disabled';
  const when = item.completed_at ? new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit',
  }).format(new Date(item.completed_at)) : '';
  main.innerHTML = pageHead(t('Gaarsiinta ', 'Delivery ') + reference(invoice.id), escape(invoice.customer),
    invoiceLink(invoice.id), `<a class="back" href="#gaarsiinta">‹ ${t('Gaarsiinta', 'Deliveries')}</a>`) + `
    <form id="delivery-detail" class="card panel settings-panel">
      <h2>${t('Xogta gaarsiinta', 'Delivery details')}</h2>
      <div class="fields">
        <label class="field wide"><span>${t('Goobta laga qaadayo', 'Pickup location')}</span>
          <input name="origin" maxlength="250" value="${escape(item.origin)}" ${lock}></label>
        <label class="field wide"><span>${t('Goobta loo geynayo', 'Delivery destination')}</span>
          <input name="destination" maxlength="250" value="${escape(item.destination)}" required ${lock}></label>
        <label class="field"><span>${t('Darawalka', 'Driver')}</span><input name="driver" maxlength="120" value="${escape(item.driver)}" ${lock}></label>
        <label class="field"><span>${t('Maalinta loo qorsheeyay', 'Scheduled date')}</span><input name="scheduled_on" type="date" value="${item.scheduled_on || ''}" ${lock}></label>
        <label class="field"><span>${t('Xaaladda', 'Status')}</span><select name="status" ${lock}>${menuOptions(deliveryLabels, item.status)}</select></label>
        <label class="field" id="receiver-field"><span>${t('Qofka guddoomay', 'Received by')}</span><input name="receiver" maxlength="120" value="${escape(item.receiver)}" ${lock}></label>
        <label class="field wide"><span>${t('Faahfaahin', 'Notes')}</span><textarea name="notes" rows="3" maxlength="600" ${lock}>${escape(item.notes)}</textarea></label>
      </div>
      ${item.completed_at ? `<p class="subtitle">${t('La geeyay', 'Delivered')} · ${opDate(new Intl.DateTimeFormat('fr-CA', { timeZone:'Africa/Nairobi', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date(item.completed_at)))} · ${when}</p>` : ''}
      <p class="error" role="alert" hidden></p>
      ${edit ? `<button class="button primary" type="submit">${t('Kaydi gaarsiinta', 'Save delivery')}</button>` : ''}
    </form>`;
  if (!edit) return;
  const form = document.querySelector('#delivery-detail');
  function showReceiver() {
    const required = form.elements.status.value === 'delivered';
    document.querySelector('#receiver-field').hidden = !required;
    form.elements.receiver.required = required;
  }
  form.elements.status.addEventListener('change', showReceiver);
  showReceiver();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    const error = form.querySelector('.error');
    error.hidden = true;
    button.disabled = true;
    try {
      await api('invoices/' + invoice.id + '/delivery', { ...Object.fromEntries(new FormData(form)), revision: item.revision || 0 });
      if (form.isConnected) saving(t('Gaarsiinta waa la kaydiyay.', 'Delivery saved.'))();
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
}

function invoiceOperations(invoice) {
  if (invoice.voided_at) return '';
  return `<div class="invoice-operations no-print">
    ${allowed('delivery.view') ? `<a class="button secondary compact" href="#gaarsiin/${invoice.id}">${t('Gaarsiinta', 'Delivery')}</a>` : ''}
    ${allowed('debt.manage') && invoice.total_cents !== invoice.paid_cents ? `<button class="button secondary compact" type="button" id="invoice-due">${t('Maalinta bixinta', 'Set due date')}</button>` : ''}
    ${allowed('finance.manage') ? `<button class="button secondary compact" type="button" id="invoice-costs">${t('Kharashka safafka', 'Line costs')}</button>` : ''}
  </div>`;
}

function invoiceOperationHandlers(invoice) {
  document.querySelector('#invoice-due')?.addEventListener('click', () => {
    actionDialog(t('Maalinta bixinta', 'Due date'), `<label class="field">
      <span>${t('Maalinta kama dambaysta ah', 'Payment due on')}</span>
      <input type="date" name="due_on" min="${invoice.issue_date}" value="${invoice.due_on || ''}" autofocus>
    </label>`, t('Kaydi', 'Save'), async body => {
      await api('invoices/' + invoice.id + '/due', body);
      return saving(t('Maalinta bixinta waa la kaydiyay.', 'Due date saved.'));
    });
  });
  document.querySelector('#invoice-costs')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const costs = await api('invoices/' + invoice.id + '/costing');
      if (button.isConnected) costDialog(invoice.id, costs);
    } catch (failure) {
      notify(failure.message);
    } finally {
      button.disabled = false;
    }
  });
}

function costDialog(id, costs) {
  const manual = costs.filter(line => line.cost_source !== 'stock');
  const options = manual.map(line => `<option value="${line.position}">${escape(invoiceLineName(line))} · ${line.position + 1}</option>`).join('');
  if (!manual.length) {
    notify(t('Dhammaan safafka kaydku ayuu kharashkooda xisaabiyay.', 'Inventory calculated the costs for all invoice lines.'));
    return;
  }
  const form = actionDialog(t('Kharashka tooska ah', 'Direct line cost'), `
    <p class="subtitle">${t('Geli wadarta kharashka tooska ah ee safka. Haddii kharashku eber yahay, geli 0.', 'Enter the total direct cost for the line. Enter 0 if the line has no direct cost.')}</p>
    <div class="fields">
      <label class="field wide"><span>${t('Saf', 'Invoice line')}</span><select name="position">${options}</select></label>
      <label class="field wide"><span>${t('Wadarta kharashka safka ($)', 'Total line cost ($)')}</span><input inputmode="decimal" maxlength="14" name="amount" required></label>
    </div>`, t('Kaydi', 'Save'), async body => {
    await api('invoices/' + id + '/costing', { ...body, amount: asDecimal(body.amount) });
    return saving(t('Kharashka safka waa la kaydiyay.', 'Line cost saved.'), () => {});
  });
  function fillAmount() {
    const line = manual.find(item => item.position === Number(form.elements.position.value));
    form.elements.amount.value = line.cost_cents === null ? '' : (line.cost_cents / 100).toFixed(2);
  }
  form.elements.position.addEventListener('change', fillAmount);
  fillAmount();
}

function financeRows(data) {
  const discount = data.discount_cents ?? 0;
  return [
    [t('Iibka ka hor qiimo-dhimista', 'Gross sales'), data.sales_cents + discount],
    [t('Qiimo-dhimisyada', 'Discounts'), -discount],
    [t('Iibka saafiga ah', 'Net sales'), data.sales_cents],
    [t('Kharashka tooska ah', 'Direct costs'), data.direct_cost_cents],
    [t('Faa’iidada guud ee la diiwaangeliyay', 'Recorded gross profit'), data.gross_profit_cents],
    [t('Kharashyada hawlgalka', 'Operating expenses'), data.expense_cents],
    [t('Khasaaraha kaydka', 'Stock waste'), data.waste_cents],
    [t('Natiijada hawlgalka ee la diiwaangeliyay', 'Recorded operating result'), data.operating_result_cents],
  ];
}

function receiptPage(invoice, paymentId) {
  const payment = invoice.payments.find(item => item.id === paymentId);
  if (!payment) throw new Error(t('Rasiidka lama helin.', 'Receipt not found.'));
  const code = 'RCT-' + String(payment.id).padStart(6, '0');
  main.innerHTML = pageHead(code, t('Rasiidka lacag-bixinta', 'Payment receipt'), `<button type="button" class="button secondary" id="print-receipt">${t('Daabac ama PDF', 'Print or save PDF')}</button>`,
    `<a class="back" href="#invoice/${invoice.id}">‹ ${reference(invoice.id)}</a>`) + `
    ${receiptPaper(invoice, payment, code)}`;
  document.querySelector('#print-receipt').addEventListener('click', () => window.print());
}

function savedCustomers(rows) {
  return rows.filter(row => row.id);
}

function customerOptions(customers) {
  return `<option value="">${t('Geli macmiilka gacanta', 'Enter customer manually')}</option>
    ${customers.map(entry => `<option value="${entry.id}">${escape(entry.customer)}${entry.phone ? ' · ' + escape(entry.phone) : ''}</option>`).join('')}`;
}

function customerDialog(entry = {}) {
  actionDialog(entry.id ? t('Wax ka beddel macmiilka', 'Edit customer') : t('Ku dar macmiil', 'Add customer'), `<div class="fields">
    <label class="field wide"><span>${t('Magaca macmiilka', 'Customer name')}</span><input name="name" value="${escape(entry.customer)}" maxlength="120" required autofocus></label>
    <label class="field wide"><span>${t('Taleefanka', 'Phone')}</span><input name="phone" type="tel" value="${escape(entry.phone)}" maxlength="35"></label>
    <label class="field wide"><span>${t('Cinwaanka', 'Address')}</span><input name="address" value="${escape(entry.address)}" maxlength="220"></label>
  </div>`, t('Kaydi', 'Save'), async body => {
    await api(entry.id ? 'customers/' + entry.id : 'customers', body, entry.id ? 'PUT' : 'POST');
    return saving(t('Macmiilka waa la kaydiyay.', 'Customer saved.'));
  });
}

function customerPage() {
  const manage = allowed('customer.manage');
  main.innerHTML = pageHead(t('Macaamiisha', 'Customers'), t('Diiwaanka macaamiisha iyo warbixinnadooda.', 'Customer directory and account statements.'),
    manage ? `<button type="button" class="button primary" id="customer-add">${t('Ku dar macmiil', 'Add customer')}</button>` : '') + `
    <section class="card operations-card">
      <div class="tools"><input id="customer-search" type="search" maxlength="120" placeholder="${t('Raadi magac ama taleefan', 'Search by name or phone')}" aria-label="${t('Raadi macmiil', 'Search customers')}"></div>
      <div id="customer-list" aria-live="polite"></div>
    </section>`;
  const input = document.querySelector('#customer-search');
  const list = document.querySelector('#customer-list');
  document.querySelector('#customer-add')?.addEventListener('click', () => customerDialog());
  let queryId = 0;
  let timer;
  async function refresh() {
    const active = ++queryId;
    try {
      const customers = await api('customers?' + new URLSearchParams({ q: input.value }));
      if (!list.isConnected || active !== queryId) return;
      list.innerHTML = renderTable(
        [t('Macmiilka', 'Customer'), t('Taleefanka', 'Phone'), t('Invoice-yo', 'Invoices'), t('Iibka', 'Sales'), t('Haraaga', 'Balance'), t('Hawl', 'Action')],
        customers.map((row, index) => [escape(row.customer), escape(row.phone || '—'), row.invoices, money(row.sales_cents), money(row.due_cents),
          `<a class="button secondary compact" href="#statement/${row.statement_key}">${t('Warbixinta', 'Statement')}</a>
          ${manage ? `<button class="button secondary compact" type="button" data-customer="${index}">${row.id ? t('Wax ka beddel', 'Edit') : t('Diiwaangeli', 'Register')}</button>` : ''}`]),
        t('Macmiil lama helin.', 'No customers found.'));
      list.querySelectorAll('[data-customer]').forEach(button => button.addEventListener('click', () => customerDialog(customers[Number(button.dataset.customer)])));
    } catch (error) {
      if (active === queryId) list.innerHTML = `<p class="error" role="alert">${escape(error.message)}</p>`;
    }
  }
  input.addEventListener('input', () => {
    clearTimeout(timer);
    queryId++;
    timer = setTimeout(refresh, 150);
  });
  refresh();
}

function dateFilter(data, id) {
  return `<form id="${id}" class="card panel report-filter operations-filter no-print">
    <label class="field"><span>${t('Bilow', 'From')}</span><input name="from" type="date" value="${data.from}" required></label>
    <label class="field"><span>${t('Dhammaad', 'To')}</span><input name="to" type="date" value="${data.to}" required></label>
    <button class="button secondary" type="submit">${t('Soo saar', 'Run report')}</button>
  </form>`;
}

function customerStatementPage(data, key) {
  const { customer, business } = data;
  main.innerHTML = pageHead(t('Warbixinta macmiilka', 'Customer statement'), escape(customer.name),
    `<button type="button" class="button primary" id="print-doc">${t('Daabac ama PDF', 'Print or save PDF')}</button>`,
    `<a class="back" href="#macaamiisha">‹ ${t('Macaamiisha', 'Customers')}</a>`) + dateFilter(data, 'statement-filter') + `
    <article class="paper-sheet">
      ${paperHeader(t('WARBIXINTA MACMIILKA', 'CUSTOMER STATEMENT'), t('Invoice-yada iyo lacagaha', 'Invoices and payments'), business,
        [[t('Bilow', 'From'), opDate(data.from)], [t('Dhammaad', 'To'), opDate(data.to)]])}
      ${paperFields(t('Macmiilka', 'Customer'), [[t('Magaca', 'Name'), customer.name],
        [t('Taleefanka', 'Phone'), customer.phone], [t('Cinwaanka', 'Address'), customer.address]])}
      <div class="paper-table">
      ${gridTable([t('Taariikhda', 'Date'), t('Tixraac', 'Reference'), t('Faahfaahin', 'Description'),
        t('Invoice ($)', 'Billed ($)'), t('Lacag ($)', 'Paid ($)'), t('Haraaga ($)', 'Balance ($)')],
      data.rows.map(entry => [opDate(entry.day), reference(entry.invoice_id),
        entry.type ? t('Lacag-bixin', 'Payment') : t('Qaansheegad', 'Invoice'),
        entry.charge ? money(entry.charge) : '—', entry.payment ? money(entry.payment) : '—', money(entry.balance)]),
      t('Muddadan wax dhaqdhaqaaq ah ma jiro.', 'No activity in this period.'))}</div>
      <div class="statement-totals">${paperMoney([
        [t('Haraagii hore', 'Opening balance'), data.opening], [t('Wadarta invoice-yada', 'Billed this period'), data.billed],
        [t('Wadarta lacagta la helay', 'Paid this period'), data.paid], [t('Haraaga dhammaadka', 'Closing balance'), data.balance, 'paper-total'],
      ])}</div>
      ${paperFooter(business, opDate(data.from) + ' – ' + opDate(data.to))}
    </article>`;
  document.querySelector('#print-doc').addEventListener('click', () => window.print());
  document.querySelector('#statement-filter').addEventListener('submit', event => {
    event.preventDefault();
    location.hash = '#statement/' + key + '?' + new URLSearchParams(new FormData(event.currentTarget));
  });
}

function expensesPrint(data, entry = null) {
  const { business } = data;
  const code = entry ? 'EXP-' + String(entry.id).padStart(6, '0') : '';
  const title = entry ? t('Warqadda kharashka', 'Expense voucher') : t('Warbixinta kharashka', 'Expense report');
  const metadata = entry ? [[t('Tixraac', 'Voucher No.'), code], [t('Taariikhda', 'Date'), opDate(entry.occurred_on)]]
    : [[t('Bilow', 'From'), opDate(data.from)], [t('Dhammaad', 'To'), opDate(data.to)]];
  const rows = entry ? [entry] : data.expenses;
  const total = rows.reduce((sum, row) => sum + (row.voided_at ? 0 : row.amount_cents), 0);
  main.innerHTML = pageHead(title, '', `<button type="button" class="button primary" id="print-doc">${t('Daabac ama PDF', 'Print or save PDF')}</button>`,
    `<a class="back" href="#kharashyada">‹ ${t('Kharashyada', 'Expenses')}</a>`) + `
    <article class="paper-sheet">
      ${paperHeader(title.toUpperCase(), t('Diiwaanka kharashka shirkadda', 'Company expense record'), business, metadata)}
      <div class="paper-table">${gridTable(
        [t('Taariikhda', 'Date'), t('Faahfaahin', 'Description'), t('Qayb', 'Category'), t('Xaalad', 'Status'), t('Qaddar', 'Amount')],
        rows.map(row => [opDate(row.occurred_on), row.description, t(...expenseLabels[row.category]),
          row.voided_at ? t('La buriyay', 'Voided') : t('La diiwaangeliyay', 'Recorded'), money(row.amount_cents)]),
        t('Muddadan kharash lama diiwaangelin.', 'No expenses were recorded in this period.'))}</div>
      ${entry?.void_reason ? `<p class="paper-notes">${t('Sababta', 'Reason')} · ${escape(entry.void_reason)}</p>` : ''}
      <div class="statement-totals">${paperMoney([[t('Wadarta kharashka', 'Total expenses'), total, 'paper-total']])}</div>
      ${entry ? paperSignatures() : ''}
      ${paperFooter(business, code || opDate(data.from) + ' – ' + opDate(data.to))}
    </article>`;
  document.querySelector('#print-doc').addEventListener('click', () => window.print());
}

function editDraft(invoice) {
  const percentage = invoice.discount_basis_points != null;
  return {
    id: invoice.id, revision: invoice.revision, request_id: crypto.randomUUID(), customer: invoice.customer, phone: invoice.phone,
    customer_id: invoice.customer_id || '', issue_date: invoice.issue_date, due_on: invoice.due_on || '', notes: invoice.notes,
    paid: (invoice.paid_cents / 100).toFixed(2), method: 'cash',
    discount_type: percentage ? 'percent' : 'amount',
    discount_value: percentage ? (invoice.discount_basis_points / 100).toFixed(2) :
      (invoice.discount_cents ? (invoice.discount_cents / 100).toFixed(2) : ''),
    lines: invoice.lines.map(line => {
      const direct = line.unit === 'flat';
      const unnamed = unnamedDirectLine(line);
      const kind = unnamed ? 'product' : line.kind;
      return { name: unnamed ? '' : line.name, kind,
        unit: direct ? (kind === 'product' ? 'kg' : 'service') : line.unit,
        quantity: direct ? '' : String(line.quantity_milli / 1000),
        price: direct ? '' : (line.price_cents / 100).toFixed(2),
        direct_amount: direct ? (line.total_cents / 100).toFixed(2) : '',
      };
    }),
  };
}

function invoiceVoidDialog(invoice) {
  const key = crypto.randomUUID();
  actionDialog(t('Tirtir invoice-ka', 'Delete invoice'), `
    <p class="subtitle">${reference(invoice.id)} · ${t('Waxaa laga saarayaa xisaabta firfircoon, kaydkana waa lagu celinayaa. Diiwaanka waxaa lagu haynayaa liiska la tirtiray.',
      'This removes the invoice from active totals, returns tracked stock and keeps the audit record in Deleted invoices.')}</p>
    <div class="fields"><label class="field wide"><span>${t('Sababta tirtiridda', 'Reason for deleting')}</span>
      <textarea name="reason" rows="2" maxlength="500" required autofocus></textarea></label>
    ${invoice.paid_cents ? `<label class="field wide checkbox-field"><input type="checkbox" name="refunded" value="yes" required>
      <span>${t('Waxaan xaqiijinayaa in lacagta la bixiyay la celiyay.', 'I confirm the recorded payment has been returned.')} ${money(invoice.paid_cents)}</span></label>` : ''}</div>`,
    t('Tirtir invoice-ka', 'Delete invoice'), async body => {
      await api('invoices/' + invoice.id, { ...body, request_id: key, revision: invoice.revision,
        confirmed_paid: invoice.paid_cents, refunded: body.refunded === 'yes' }, 'DELETE');
      return saving(t('Invoice-ka waa la tirtiray.', 'Invoice deleted.'), () => { location.hash = '#invoice-yada'; });
    }, 'danger');
}

function paperHeader(title, subtitle, business, metadata) {
  const contacts = [business.address, business.phone, business.email].filter(Boolean);
  return `<header class="paper-header">
    <div class="paper-masthead">
      ${faanLogo('paper-logo')}
      <div class="paper-issuer"><strong>${escape(business.name)}</strong>
        ${contacts.map(contact => `<span>${escape(contact)}</span>`).join('')}</div>
    </div>
    <div class="paper-identity">
      <div><h2>${title}</h2><p>${subtitle}</p></div>
      <dl>${metadata.map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value || '—')}</dd></div>`).join('')}</dl>
    </div>
  </header>`;
}

function paperBusiness(invoice) {
  return { name: invoice.seller_name, address: invoice.seller_address, phone: invoice.document_phone ?? invoice.seller_phone, email: invoice.seller_email };
}

function paperFooter(business, referenceCode) {
  const details = [business.phone, business.email, business.address].filter(Boolean);
  return `<footer class="paper-footer">
    <div><strong>${escape(business.name)}</strong><span>${escape(referenceCode)}</span></div>
    ${details.length ? `<p>${details.map(escape).join(' · ')}</p>` : ''}
  </footer>`;
}

function paperFields(title, fields, status = '') {
  return `<section class="paper-fields">
    <div class="paper-section-head"><h3>${title}</h3>${status}</div>
    <dl>${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value || '—')}</dd></div>`).join('')}</dl>
  </section>`;
}

function paperMoney(rows) {
  return `<dl class="paper-money">${rows.map(([label, value, style = '']) => `
    <div class="${style}"><dt>${label}</dt><dd>${money(value)}</dd></div>`).join('')}</dl>`;
}

function invoiceDiscountRows(invoice) {
  const amount = invoice.discount_cents ?? 0;
  if (!amount) return [];
  const rate = invoice.discount_basis_points;
  const discount = t('Qiimo-dhimis', 'Discount') + (rate == null ? '' : ' (' + number.format(rate / 100) + '%)');
  return [[t('Wadarta hoose', 'Subtotal'), invoice.total_cents + amount], [discount, -amount]];
}

function paperSignatures() {
  return `<div class="paper-signatures">
    <div><strong>${t('Saxiixa macmiilka', 'Customer signature')}</strong><span>${t('Magaca iyo taariikhda', 'Name and date')}</span></div>
    <div><strong>${t('Saxiixa FAAN Logistics', 'FAAN Logistics signature')}</strong><span>${t('Magaca iyo taariikhda', 'Name and date')}</span></div>
  </div>`;
}

function documentQr(token, label) {
  if (!token) return '';
  const url = new URL('verify.php', location.href);
  url.searchParams.set('t', token);
  url.searchParams.set('lang', language);
  const qr = qrcodegen.QrCode.encodeText(url.href, qrcodegen.QrCode.Ecc.MEDIUM);
  const size = qr.size + 8;
  const modules = [];
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      if (qr.getModule(x, y)) modules.push('M' + (x + 4) + ',' + (y + 4) + 'h1v1h-1z');
    }
  }
  return `<a class="paper-qr" href="${escape(url.href)}" target="_blank" rel="noopener noreferrer">
    <svg xmlns="http://www.w3.org/2000/svg" width="112" height="112" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" aria-hidden="true">
      <rect width="${size}" height="${size}" fill="#fff"/><path d="${modules.join('')}" fill="#000"/>
    </svg>
    <span><strong>${label}</strong><small>${t('Iskaann garee QR-ka', 'Scan the QR code')}</small></span>
  </a>`;
}

function directAmountLabel() {
  return t('Lacag toos ah', 'Direct amount');
}

function unnamedDirectLine(line) {
  return line.unit === 'flat' && line.kind === 'service' && line.name === 'Direct amount';
}

function invoiceLineName(line) {
  return unnamedDirectLine(line) ? directAmountLabel() : line.name;
}

function invoicePaper(invoice) {
  const business = paperBusiness(invoice);
  const ref = reference(invoice.id);
  const discounts = invoiceDiscountRows(invoice);
  const paymentMethods = new Set(invoice.payments.map(payment => payment.method));
  const hasProducts = invoice.lines.some(line => line.kind === 'product');
  const hasServices = invoice.lines.some(line => line.kind === 'service' && !unnamedDirectLine(line));
  const service = hasProducts && hasServices ? t('Badeecado iyo adeegyo', 'Goods and services') :
    hasProducts ? t('Badeecado', 'Goods') : hasServices ? t('Adeegyo', 'Services') : directAmountLabel();
  const blanks = Array.from({ length: Math.max(0, 4 - invoice.lines.length) }, () =>
    '<tr class="paper-blank" aria-hidden="true"><td colspan="5">&nbsp;</td></tr>').join('');
  return `<article class="paper-sheet invoice-paper" aria-label="${t('Invoice la daabici karo', 'Printable invoice')}">
    ${paperHeader(t('QAANSHEEGAD', 'INVOICE'), t('Qaansheegadka badeecadaha iyo adeegyada', 'Billing for goods and services'), business, [
      [t('Lambarka invoice-ka', 'Invoice No.'), ref],
      [t('Taariikhda', 'Issue date'), opDate(invoice.issue_date)],
      [t('Maalinta bixinta', 'Due date'), opDate(invoice.due_on)],
    ])}
    ${paperFields(t('Biilka loo diray', 'Bill to'), [
      [t('Magaca macmiilka', 'Customer name'), invoice.customer],
      [t('Goobta laga qaadayo', 'Pickup from'), invoice.delivery_origin],
      [t('Taleefanka', 'Phone'), invoice.phone],
      [t('Goobta loo geynayo', 'Deliver to'), invoice.delivery_destination],
      [t('Taariikhda gaarsiinta', 'Delivery date'), invoice.delivery_date ? opDate(invoice.delivery_date) : ''],
      [t('Nooca adeegga', 'Service type'), service],
    ], badge(invoice))}
    <div class="table-scroll paper-table" tabindex="0"><table class="doc-items"><thead><tr>
      <th scope="col">#</th><th scope="col">${t('Sharaxaadda badeecadda / adeegga', 'Product / service description')}</th>
      <th class="numeric" scope="col">${t('Tirada', 'Quantity')}</th><th class="numeric" scope="col">${t('Qiimaha', 'Unit price')}</th>
      <th class="numeric" scope="col">${t('Wadarta', 'Amount')}</th>
    </tr></thead><tbody>
      ${invoice.lines.map((line, index) => `<tr><td>${index + 1}</td><td>${escape(invoiceLineName(line))}</td>
        <td class="numeric">${line.unit === 'flat' ? '—' : number.format(line.quantity_milli / 1000) + ' ' + t(...units[line.unit])}</td>
        <td class="numeric">${line.unit === 'flat' ? '—' : money(line.price_cents)}</td><td class="numeric">${money(line.total_cents)}</td></tr>`).join('')}
      ${blanks}
    </tbody></table></div>
    <div class="paper-bottom">
      <div><h3>${t('Habka lacag-bixinta', 'Payment method')}</h3>
        <ul class="paper-methods">${Object.entries(methods).map(([key, names]) => `<li>
          <span class="payment-box" aria-hidden="true">${paymentMethods.has(key) ? '✓' : ''}</span>
          ${t(...names)}${paymentMethods.has(key) ? `<span class="sr-only"> · ${t('La isticmaalay', 'Used')}</span>` : ''}
        </li>`).join('')}</ul>
        <h3>${t('Fiiro gaar ah', 'Additional notes')}</h3><p class="paper-notes">${escape(invoice.notes || '—')}</p>
        ${documentQr(invoice.verification_token, t('Xaqiiji invoice-ka', 'Verify invoice'))}
      </div>
      ${paperMoney([
        ...(discounts.length ? discounts : [[t('Wadarta hoose', 'Subtotal'), invoice.total_cents]]),
        [t('Wadarta (USD)', 'Total (USD)'), invoice.total_cents, 'paper-total'],
        [t('La bixiyay', 'Paid'), invoice.paid_cents],
        [t('Haraaga', 'Balance due'), invoice.total_cents - invoice.paid_cents, 'paper-balance'],
      ])}
    </div>
    ${invoice.voided_at ? `<p class="paper-notes">${t('Sababta tirtiridda', 'Deletion reason')} · ${escape(invoice.void_reason)}</p>` : ''}
    ${paperSignatures()}
    ${paperFooter(business, ref)}
  </article>`;
}

function receiptPaper(invoice, payment, code) {
  const business = paperBusiness(invoice);
  return `<article class="paper-sheet receipt-document">
    ${paperHeader(t('RASIID', 'RECEIPT'), t('Caddeynta lacag-bixinta', 'Payment acknowledgment'), business, [
      [t('Lambarka rasiidka', 'Receipt No.'), code],
      [t('Tixraaca invoice-ka', 'Invoice ref.'), reference(invoice.id)],
      [t('Taariikhda lacagta', 'Payment date'), opDate(payment.paid_on)],
    ])}
    ${paperFields(t('Lacagta laga qabtay', 'Received from'), [
      [t('Magaca macmiilka', 'Customer name'), invoice.customer],
      [t('Taleefanka', 'Phone'), invoice.phone],
      [t('Habka lacag-bixinta', 'Payment method'), t(...methods[payment.method])],
      [t('Xaaladda invoice-ka', 'Invoice status'), status(invoice)[1]],
    ])}
    <div class="table-scroll paper-table" tabindex="0"><table>
      <thead><tr><th scope="col">${t('Sharaxaad', 'Description')}</th><th scope="col" class="numeric">${t('Lacagta la helay', 'Amount received')}</th></tr></thead>
      <tbody><tr><td>${t('Lacag-bixin ku socota', 'Payment against')} ${reference(invoice.id)}</td><td class="numeric">${money(payment.amount_cents)}</td></tr></tbody>
    </table></div>
    <div class="paper-bottom">
      <div><h3>${t('Tixraac', 'Reference')}</h3><p class="paper-notes">${code} · ${reference(invoice.id)}</p>
        ${documentQr(payment.verification_token, t('Xaqiiji rasiidka', 'Verify receipt'))}</div>
      ${paperMoney([
        [t('Rasiidkan (USD)', 'This receipt (USD)'), payment.amount_cents, 'paper-total'],
        ...invoiceDiscountRows(invoice),
        [t('Wadarta invoice-ka', 'Invoice total'), invoice.total_cents],
        [t('Haraaga hadda', 'Current balance'), invoice.total_cents - invoice.paid_cents, 'paper-balance'],
      ])}
    </div>
    ${paperSignatures()}
    ${paperFooter(business, code)}
  </article>`;
}

function reportPaper(data, period) {
  const tables = reportTables(data);
  const periodText = period === 'daily' ? t('Maalinle', 'Daily') :
    period === 'weekly' ? t('Toddobaadle', 'Weekly') : period === 'monthly' ? t('Bille', 'Monthly') : t('Taariikho la doortay', 'Custom range');
  return `<article class="paper-sheet report-paper" aria-label="${t('Warbixinta la daabici karo', 'Printable report')}">
    ${paperHeader(t('WARBIXINTA IIBKA', 'SALES REPORT'), t('Iibka, lacagaha la helay iyo faa’iidada', 'Sales, collections and profitability'), data.business, [
      [t('Muddada', 'Period'), periodText],
      [t('Bilow', 'From'), opDate(data.from)],
      [t('Dhammaad', 'To'), opDate(data.to)],
    ])}
    <section class="paper-report-summary">
      <h3>${t('Dulmarka warbixinta', 'Report summary')}</h3>
      <dl>${reportMetrics(data).map(([label, amount, hint]) => `<div><dt>${label}</dt><dd>${amount}</dd><small>${hint}</small></div>`).join('')}</dl>
    </section>
    <section class="paper-table report-section">
      <h3>${t('Dhaqdhaqaaqa maalinlaha', 'Daily sales and collections')}</h3>
      ${gridTable(tables.daily.headers, tables.daily.rows, t('Muddadan wax dhaqdhaqaaq ah lama diiwaangelin.', 'No activity recorded in this period.'))}
    </section>
    <div class="report-split">
      <section class="paper-table report-section">
        <h3>${t('Lacagaha hab bixineed kasta', 'Collections by payment method')}</h3>
        ${gridTable(tables.methods.headers, tables.methods.rows, t('Muddadan lacag lama diiwaangelin.', 'No payments recorded.'))}
      </section>
      <section class="paper-table report-section">
        <h3>${t('10-ka shay ee iibkoodu ugu badan yahay', 'Top 10 items by sales value')}</h3>
        ${gridTable(tables.items.headers, tables.items.rows, t('Muddadan wax iib ah lama diiwaangelin.', 'No sales recorded.'))}
      </section>
    </div>
    <section class="paper-table report-section">
      <h3>${t('Faa’iidada iyo khasaaraha', 'Profit and loss')}</h3>
      ${data.missing_costs ? `<p class="finance-note">${data.missing_costs} ${t('saf ayuu kharash toos ahi ka maqan yahay. Natiijadu waxay ku salaysan tahay xogta la diiwaangeliyay.', 'invoice lines have no direct cost on record. Results use the costs recorded so far.')}</p>` : ''}
      ${gridTable([t('Qayb', 'Metric'), 'USD'], financeRows(data).map(([label, cents]) => [label, money(cents)]), '')}
    </section>
    ${paperFooter(data.business, opDate(data.from) + ' – ' + opDate(data.to))}
  </article>`;
}

const main = document.querySelector('main');
const toast = document.querySelector('#toast');
const dialog = document.querySelector('#dialog');
const flow = { rendered: false, generation: 0, draft: null, toastTimer: 0, user: null, reportQuery: null };
const units = { kg: ['kg', 'kg'], piece: ['xabbo', 'pcs'], service: ['adeeg', 'service'] };
const methods = { cash: ['Kaash', 'Cash'], mobile: ['Lacag mobil', 'Mobile money'], bank: ['Bangiga', 'Bank'], other: ['Hab kale', 'Other'] };
const sections = {
  guud: ['Guudmar', 'Overview'], 'invoice-yada': ['Invoice-yada', 'Invoices'], cusub: ['Invoice cusub', 'New invoice'],
  invoice: ['Invoice', 'Invoice'], 'invoice-edit': ['Wax ka beddel invoice-ka', 'Edit invoice'],
  statement: ['Warbixinta macmiilka', 'Customer statement'], 'expenses-print': ['Warbixinta kharashka', 'Expense report'],
  'expense-voucher': ['Warqadda kharashka', 'Expense voucher'], liiska: ['Liiska iibka', 'Catalog'], macaamiisha: ['Macaamiisha', 'Customers'],
  kaydka: ['Kaydka', 'Stock'], kharashyada: ['Kharashyada', 'Expenses'], deymaha: ['Deymaha', 'Receivables'],
  gaarsiinta: ['Gaarsiinta', 'Deliveries'], gaarsiin: ['Gaarsiinta', 'Delivery'], rasiid: ['Rasiid', 'Receipt'],
  dejinta: ['Dejinta', 'Settings'], warbixinnada: ['Warbixinnada', 'Reports'], shaqaalaha: ['Shaqaalaha', 'Staff'],
};
const restrictedRoutes = {
  kaydka: 'stock.view', kharashyada: 'finance.manage', gaarsiinta: 'delivery.view', gaarsiin: 'delivery.view',
  'invoice-edit': 'invoice.edit', 'expenses-print': 'finance.manage', 'expense-voucher': 'finance.manage',
  cusub: 'invoice.create', warbixinnada: 'report.view', shaqaalaha: 'user.manage', dejinta: 'settings.manage',
};
const allowed = permission => !!flow.user?.capabilities.includes(permission);
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const months = ['Jannaayo', 'Febraayo', 'Maarso', 'Abriil', 'Maajo', 'Juun', 'Luulyo', 'Agoosto', 'Sebteembar', 'Oktoobar', 'Nofeembar', 'Diseembar'];
const days = ['Axa', 'Isn', 'Tal', 'Arb', 'Kha', 'Jim', 'Sab'];
const englishDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const englishDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
const htmlEscapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => htmlEscapes[character]);
}

function money(cents) {
  return usd.format(cents / 100);
}

function reference(id) {
  return 'INV-' + String(id).padStart(6, '0');
}

function dateLabel(date) {
  if (language === 'en') return englishDate.format(new Date(date + 'T00:00:00Z'));
  const [year, month, day] = date.split('-').map(Number);
  return day + ' ' + months[month - 1] + ' ' + year;
}

function today() {
  const pieces = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts();
  const date = Object.fromEntries(pieces.map(piece => [piece.type, piece.value]));
  return [date.year, date.month, date.day].join('-');
}

function asDecimal(value) {
  return String(value).trim().replace(',', '.').replace(/^\.(?=\d)/, '0.').replace(/(\d)\.$/, '$1');
}

function decimalInt(value, decimals) {
  const normalized = asDecimal(value);
  const test = decimals ? new RegExp('^\\d+(?:\\.\\d{1,' + decimals + '})?$') : /^\d+$/;
  if (!test.test(normalized) || normalized.length > 16) return null;
  const [whole, fraction = ''] = normalized.split('.');
  const result = Number(whole) * 10 ** decimals + Number(fraction.padEnd(decimals, '0'));
  return Number.isSafeInteger(result) ? result : null;
}

function discountPreview(subtotal, type, input) {
  if (asDecimal(input) === '') return 0;
  const value = decimalInt(input, 2);
  if (value === null || value > (type === 'percent' ? 10000 : subtotal)) return null;
  if (type === 'amount') return value;
  return Math.floor(subtotal / 10000) * value + Math.floor(((subtotal % 10000) * value + 5000) / 10000);
}

function status(invoice) {
  if (invoice.voided_at) return ['unpaid', t('La tirtiray', 'Deleted')];
  if (!invoice.total_cents) return ['paid', t('Lacag laguma laha', 'No payment due')];
  if (invoice.paid_cents === invoice.total_cents) return ['paid', t("Waa la bixiyay", "Paid")];
  return invoice.paid_cents ? ['partial', t("Qayb baa la bixiyay", "Partially paid")] : ['unpaid', t("Lama bixin", "Unpaid")];
}

function badge(invoice) {
  const [style, label] = status(invoice);
  return `<span class="tag ${style}">${label}</span>`;
}

function notify(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(flow.toastTimer);
  flow.toastTimer = setTimeout(() => { toast.hidden = true; }, 4300);
}

async function api(path, body, method = 'POST') {
  const headers = { 'Accept-Language': language };
  const options = body === undefined ? { headers } : {
    method, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  };
  const [endpoint, params] = path.split('?');
  const query = new URLSearchParams(params);
  query.set('r', endpoint);
  const response = await fetch('api.php?' + query.toString(), options);
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error(t("Xogta lama soo qaadin. Dib u cusbooneysii bogga.", "Data could not be loaded. Reload the page."));
  }
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.error || t('Codsiga lama dhammaystirin.', 'The request could not be completed.'));
    error.code = payload.code;
    throw error;
  }
  return payload;
}

function updateBusiness(business) {
  document.querySelector('#business-name').textContent = business.name;
  document.querySelector('#business-initial').textContent = Array.from(business.name)[0]?.toUpperCase() || 'G';
}

function empty(title, copy, action = '') {
  return `<div class="empty"><span class="empty-icon" aria-hidden="true">▤</span><b>${title}</b><p>${copy}</p>${action}</div>`;
}

function pageHead(title, subtitle, buttons = '', back = '') {
  return `<header class="page-head">
    <div>${back}<h1>${title}</h1>${subtitle ? `<p class="subtitle">${subtitle}</p>` : ''}</div>
    ${buttons ? `<div class="page-actions">${buttons}</div>` : ''}
  </header>`;
}

const newButton = () => allowed('invoice.create') ? `<a class="button primary" href="#cusub"><span aria-hidden="true">＋</span> ${t("Invoice cusub", "New invoice")}</a>` : '';
const issueDate = max => `<input name="issue_date" type="date" min="1900-01-01" max="${max}" required>`;

function renderDashboard(data) {
  updateBusiness(data.business);
  const metrics = [
    ['◩', t("Iibka bishan", "Sales this month"), money(data.sales_cents), t("Wadarta invoice-yada", "Total invoiced")],
    ['✓', t("Lacag la helay bishan", "Collections this month"), money(data.revenue_cents), t("Lacagaha la diiwaangeliyay", "Payments recorded")],
    ['◷', t("Haraaga macaamiisha", "Outstanding balances"), money(data.due_cents), number.format(data.due_count) + ' ' + t('invoice oo furan', data.due_count === 1 ? 'open invoice' : 'open invoices')],
    ['▤', t("Dhammaan invoice-yada", "All invoices"), number.format(data.invoice_count), t("Tirada la diiwaangeliyay", "Invoices on record")],
  ];
  const highest = Math.max(...data.series.map(day => day.sales_cents));
  const chartColumns = data.series.map(item => {
    const percentage = highest ? item.sales_cents / highest * 100 : 0;
    const label = dateLabel(item.day) + ' · ' + money(item.sales_cents);
    return `<div class="chart-column" title="${label}">
      <span class="chart-bar" style="height:${percentage}%"></span>
    </div>`;
  }).join('');
  const recent = data.recent.length ? `<ul class="recent-list">${data.recent.map(invoice => `
    <li><a href="#invoice/${invoice.id}">
      <div><span class="recent-name">${escape(invoice.customer)}</span><span class="meta">${reference(invoice.id)} · ${dateLabel(invoice.issue_date)}</span></div>
      <div class="recent-total"><strong>${money(invoice.total_cents)}</strong><span class="meta">${status(invoice)[1]}</span></div>
    </a></li>`).join('')}</ul>` : empty(t("Weli invoice lama samayn", "No invoices yet"), t("Invoice-yada la kaydiyo halkan ayay ka muuqdaan.", "Saved invoices will appear here."));
  return `<section class="hero">
    <div class="hero-art" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <div class="hero-copy"><span class="hero-date">${dateLabel(data.today)}</span>
      <h1>${escape(data.business.name)}</h1>
      <p>${t("Samee invoice iibka qudaarta iyo adeegyada, kadibna la soco lacagta la bixiyay iyo haraaga.", "Invoice produce and services, and track payments and outstanding balances.")}</p>
      ${allowed('invoice.create') ? `<a class="button lime" href="#cusub"><span aria-hidden="true">＋</span> ${t("Samee invoice", "Create invoice")}</a>` : ''}
    </div>
  </section>
  <section class="metrics" aria-label="${t("Tirooyinka iibka", "Sales metrics")}">${metrics.map(([icon, title, amount, meta], index) => `
    <article class="card metric"><div class="metric-label"><span class="metric-icon ${index === 2 ? 'orange' : ''}" aria-hidden="true">${icon}</span>${title}</div>
      <strong>${amount}</strong><small>${meta}</small></article>`).join('')}
  </section>
  <section class="dashboard-data">
    <article class="card"><div class="card-head"><div><h2>${t("Iibka toddobaadka", "Weekly sales")}</h2><p>${t("7-dii maalmood ee u dambeeyay", "Last 7 days")}</p></div></div>
      <div class="chart" role="img" aria-label="${escape(data.series.map(item => dateLabel(item.day) + ' ' + money(item.sales_cents)).join(', '))}">
        <div class="chart-plot">${chartColumns}${highest ? '' : `<span class="chart-zero">${t("Weli wax iib ah lama diiwaangelin", "No sales recorded yet")}</span>`}</div>
        <div class="chart-days">${data.series.map(item => `<span>${t(days, englishDays)[new Date(item.day + 'T00:00:00Z').getUTCDay()]}</span>`).join('')}</div>
      </div>
    </article>
    <article class="card"><div class="card-head"><div><h2>${t("Invoice-yadii u dambeeyay", "Recent invoices")}</h2></div><a class="link" href="#invoice-yada">${t("Arag dhammaan", "View all")}</a></div>${recent}</article>
  </section>`;
}

function freshLine() {
  return { name: '', kind: 'product', unit: 'kg', quantity: '', price: '', direct_amount: '' };
}

function blankDraft() {
  return { request_id: crypto.randomUUID(), customer: '', phone: '', issue_date: today(), due_on: '', notes: '', paid: '', method: 'cash',
    discount_type: 'amount', discount_value: '',
    lines: [freshLine()] };
}

function hasLineValues(line) {
  return [line.name, line.quantity, line.price, line.direct_amount].some(value => value.trim() !== '');
}

function unitOptions(kind, selection) {
  const choices = kind === 'service' ? ['service'] : ['kg', 'piece'];
  return choices.map(unit => `<option value="${unit}" ${unit === selection ? 'selected' : ''}>${t(...units[unit])}</option>`).join('');
}

function methodOptions() {
  return Object.entries(methods).map(([key, label]) => `<option value="${key}">${t(...label)}</option>`).join('');
}

function lineMarkup(item) {
  return `<div class="line" role="group" aria-label="${t("Saf iib", "Invoice line")}">
    <label class="field line-name"><span>${t("Magaca badeecadda ama adeegga", "Product or service name")}</span>
      <input data-key="name" list="catalog-options" placeholder="${t("Tusaale: Yaanyo ama Gaarsiin", "Example: Tomatoes or delivery")}" maxlength="120" required value="${escape(item.name)}">
    </label>
    <label class="field line-type"><span>${t("Nooca", "Type")}</span>
      <select data-key="kind"><option value="product">${t("Badeecad", "Product")}</option><option value="service" ${item.kind === 'service' ? 'selected' : ''}>${t("Adeeg", "Service")}</option></select>
    </label>
    <label class="field"><span>${t("Halbeeg", "Unit")}</span>
      <select data-key="unit">${unitOptions(item.kind, item.unit)}</select>
    </label>
    <label class="field"><span data-role="quantity-label">${item.unit === 'kg' ? t("Miisaan (kg)", "Weight (kg)") : t("Tiro", "Quantity")}</span>
      <input data-key="quantity" inputmode="${item.unit === 'kg' ? 'decimal' : 'numeric'}" maxlength="12" placeholder="${item.unit === 'kg' ? '0.000' : '0'}" required value="${escape(item.quantity)}">
    </label>
    <label class="field"><span>${directAmountLabel()} ($)</span>
      <input data-key="direct_amount" inputmode="decimal" maxlength="16" placeholder="0.00" aria-describedby="direct-amount-hint" value="${escape(item.direct_amount)}">
    </label>
    <label class="field"><span>${t("Qiimaha halbeegga ($)", "Unit price ($)")}</span>
      <input data-key="price" inputmode="decimal" maxlength="12" placeholder="0.00" required value="${escape(item.price)}">
    </label>
    <div class="line-footer"><span class="line-total" data-role="line-total">${t('Wadarta safka', 'Line total')} · ${money(0)}</span><button type="button" class="remove-line" data-action="remove">${t("Ka saar", "Remove")}</button></div>
  </div>`;
}

function invoiceEditor(catalog, customers, invoice = null) {
  const editing = Boolean(invoice);
  if (editing && (!flow.editDraft || flow.editDraft.id !== invoice.id || flow.editDraft.revision !== invoice.revision)) flow.editDraft = editDraft(invoice);
  const draft = editing ? flow.editDraft : (flow.draft ||= blankDraft());
  const lines = draft.lines.length ? draft.lines : [freshLine()];
  main.innerHTML = pageHead(editing ? t('Wax ka beddel invoice-ka', 'Edit invoice') + ' · ' + reference(invoice.id) : t('Invoice cusub', 'New invoice')) + `
  <form id="invoice-form" class="editor-grid">
    <div class="editor-main">
      <section class="card panel" aria-labelledby="customer-title"><h2 id="customer-title">${t("Xogta macmiilka", "Customer details")}</h2>
        <div class="fields">
          <label class="field wide"><span>${t('Macmiil diiwaangashan', 'Saved customer')}</span><select name="customer_id">${customerOptions(customers)}</select></label>
          <label class="field"><span>${t("Magaca macmiilka", "Customer name")}</span><input name="customer" maxlength="120" placeholder="${t("Magaca ama shirkadda", "Person or company name")}" required></label>
          <label class="field"><span>${t('Taleefan', 'Phone')} <span class="optional">${t("(ikhtiyaari)", "(optional)")}</span></span><input name="phone" type="tel" maxlength="35" placeholder="+252"></label>
          <label class="field"><span>${t("Taariikhda invoice-ka", "Invoice date")}</span>${issueDate(today())}</label>
          <label class="field"><span>${t('Maalinta bixinta', 'Payment due date')} <span class="optional">${t('(ikhtiyaari)', '(optional)')}</span></span><input type="date" name="due_on"></label>
        </div>
      </section>
      <section class="card panel" aria-labelledby="sales-title"><h2 id="sales-title">${t("Badeecadaha iyo adeegyada", "Products and services")}</h2>
        <datalist id="catalog-options">${[...new Set(catalog.map(item => item.name))].map(name => `<option value="${escape(name)}"></option>`).join('')}</datalist>
        <div class="line-stack" id="line-stack">${lines.map(lineMarkup).join('')}</div>
        <p id="direct-amount-hint">${t('Ku qor magaca iyo lacagta tooska ah, ama lacagta tooska ah bannaan ka tag si aad u isticmaasho kg ama xabbo.', 'Enter the item name and a direct amount, or leave the amount blank to price by weight or quantity.')}</p>
        <button class="button secondary" type="button" id="add-line"><span aria-hidden="true">＋</span> ${t("Ku dar saf", "Add line")}</button>
      </section>
      <section class="card panel"><label class="field"><span>${t('Faahfaahin', 'Notes')} <span class="optional">${t("(ikhtiyaari)", "(optional)")}</span></span><textarea name="notes" rows="2" maxlength="1000" placeholder="${t("Faahfaahin aad rabto inay invoice-ka ka muuqato", "Notes to display on the invoice")}"></textarea></label></section>
    </div>
    <aside class="card panel summary" aria-label="${t("Xisaabta invoice-ka", "Invoice summary")}"><h2>${t("Xisaabta invoice-ka", "Invoice summary")}</h2>
      <div class="discount-fields">
        <label class="field"><span>${t('Nooca qiimo-dhimista', 'Discount type')}</span><select name="discount_type">
          <option value="amount">${t('Lacag ($)', 'Amount ($)')}</option><option value="percent">${t('Boqolkiiba (%)', 'Percent (%)')}</option>
        </select></label>
        <label class="field"><span>${t('Qiimo-dhimis', 'Discount')}</span><input name="discount_value" inputmode="decimal" maxlength="16" placeholder="0.00"></label>
      </div>
      <div class="summary-breakdown" aria-live="polite">
        <div class="summary-row"><span>${t('Wadarta hoose', 'Subtotal')}</span><strong id="summary-subtotal">${money(0)}</strong></div>
        <div class="summary-row"><span>${t('Qiimo-dhimis', 'Discount')}</span><strong id="summary-discount">${money(0)}</strong></div>
        <div class="summary-row"><span>${t("Wadarta", "Total")}</span><strong id="summary-total">${money(0)}</strong></div>
        <div class="summary-row"><span>${t("La bixiyay", "Paid")}</span><strong id="summary-paid">${money(0)}</strong></div>
        <div class="summary-row grand"><span>${t("Haraaga", "Balance due")}</span><strong id="summary-due">${money(0)}</strong></div>
      </div>
      <div class="money-inputs" ${editing ? 'hidden' : ''}>
        <label class="field"><span>${t("Lacag hadda la bixiyay ($)", "Payment received now ($)")}</span><input name="paid" inputmode="decimal" maxlength="16" placeholder="0.00"></label>
        <label class="field" id="method-field" hidden><span>${t("Habka bixinta", "Payment method")}</span><select name="method">${methodOptions()}</select></label>
      </div>
      <p class="error" id="invoice-error" role="alert" hidden></p>
      <button class="button primary" type="submit">${t("Kaydi invoice-ka", "Save invoice")}</button>
    </aside>
  </form>`;
  const form = document.querySelector('#invoice-form');
  const stack = document.querySelector('#line-stack');
  const fields = ['customer', 'customer_id', 'phone', 'issue_date', 'due_on', 'notes', 'paid', 'method', 'discount_type', 'discount_value'];
  for (const name of fields) form.elements[name].value = draft[name] ?? '';
  const visibleLines = () => [...stack.querySelectorAll('.line')];
  function capture() {
    for (const name of fields) draft[name] = form.elements[name].value;
    draft.lines = visibleLines().map(line => Object.fromEntries(
      [...line.querySelectorAll('[data-key]')].map(input => [input.dataset.key, input.value])
    ));
  }
  function update() {
    capture();
    form.elements.due_on.min = draft.issue_date;
    let subtotal = 0;
    const rendered = visibleLines();
    draft.lines.forEach((line, index) => {
      const row = rendered[index];
      const direct = line.direct_amount.trim() !== '';
      const directAmount = decimalInt(line.direct_amount, 2);
      const weight = line.unit === 'kg';
      const qty = decimalInt(line.quantity, weight ? 3 : 0);
      const price = decimalInt(line.price, 2);
      const measured = qty !== null && qty <= (weight ? 99999999 : 99999) && price !== null && price <= 9999999
        ? Math.floor((qty * (weight ? 1 : 1000) * price + 500) / 1000) : 0;
      const lineTotal = direct ? (directAmount !== null && directAmount <= 9999999999 ? directAmount : 0) : measured;
      subtotal += lineTotal;
      row.querySelector('[data-role="line-total"]').textContent = t('Wadarta safka', 'Line total') + ' · ' + money(lineTotal);
      const measuredRequired = !direct && hasLineValues(line);
      row.querySelector('[data-key="name"]').required = measuredRequired;
      row.querySelector('[data-key="unit"]').disabled = direct;
      for (const key of ['quantity', 'price']) {
        const input = row.querySelector('[data-key="' + key + '"]');
        input.disabled = direct;
        input.required = measuredRequired;
      }
      row.querySelector('[data-action="remove"]').hidden = rendered.length === 1;
    });
    const discount = discountPreview(subtotal, draft.discount_type, draft.discount_value);
    const total = discount === null ? null : subtotal - discount;
    form.elements.discount_value.setCustomValidity(discount === null ? t(
      'Geli qiimo-dhimis sax ah oo ku jirta xadka wadarta hoose ama 100%.',
      'Enter a valid discount within the subtotal or 100%.') : '');
    const paid = decimalInt(draft.paid, 2) || 0;
    document.querySelector('#summary-subtotal').textContent = money(subtotal);
    document.querySelector('#summary-discount').textContent = discount === null ? '—' : money(discount ? -discount : 0);
    document.querySelector('#summary-total').textContent = total === null ? '—' : money(total);
    document.querySelector('#summary-paid').textContent = money(paid);
    document.querySelector('#summary-due').textContent = total === null || paid > total ? '—' : money(total - paid);
    document.querySelector('#method-field').hidden = paid <= 0;
    document.querySelector('#add-line').disabled = rendered.length >= 41;
  }
  form.elements.customer_id.addEventListener('change', () => {
    const entry = customers.find(row => row.id === Number(form.elements.customer_id.value));
    if (entry) {
      form.elements.customer.value = entry.customer;
      form.elements.phone.value = entry.phone;
      update();
    }
  });
  form.addEventListener('input', event => {
    if (['customer', 'phone'].includes(event.target.name)) form.elements.customer_id.value = '';
    update();
  });
  form.elements.discount_type.addEventListener('change', update);
  stack.addEventListener('change', event => {
    const input = event.target;
    if (!['name', 'kind', 'unit'].includes(input.dataset.key)) return;
    const row = input.closest('.line');
    const kind = row.querySelector('[data-key="kind"]');
    const unit = row.querySelector('[data-key="unit"]');
    if (input.dataset.key === 'name') {
      const matches = catalog.filter(item => item.name.toLowerCase() === input.value.trim().toLowerCase());
      if (matches.length === 1) {
        kind.value = matches[0].kind;
        unit.innerHTML = unitOptions(kind.value, matches[0].unit);
      }
    }
    if (input.dataset.key === 'kind') unit.innerHTML = unitOptions(kind.value, kind.value === 'service' ? 'service' : 'kg');
    const weight = unit.value === 'kg';
    row.querySelector('[data-role="quantity-label"]').textContent = weight ? t("Miisaan (kg)", "Weight (kg)") : t("Tiro", "Quantity");
    const qty = row.querySelector('[data-key="quantity"]');
    qty.inputMode = weight ? 'decimal' : 'numeric';
    qty.placeholder = weight ? '0.000' : '0';
    update();
  });
  stack.addEventListener('click', event => {
    const button = event.target.closest('[data-action="remove"]');
    if (!button || button.hidden) return;
    button.closest('.line').remove();
    update();
    document.querySelector('#add-line').focus();
  });
  document.querySelector('#add-line').addEventListener('click', () => {
    if (visibleLines().length >= 41) return;
    stack.insertAdjacentHTML('beforeend', lineMarkup(freshLine()));
    update();
    stack.lastElementChild.querySelector('[data-key="name"]').focus();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    capture();
    const button = form.querySelector('[type="submit"]');
    const error = document.querySelector('#invoice-error');
    error.hidden = true;
    button.disabled = true;
    try {
      const body = {
        ...draft, paid: asDecimal(draft.paid), discount_value: asDecimal(draft.discount_value),
        lines: draft.lines.filter(hasLineValues).map(line => {
          const direct = asDecimal(line.direct_amount);
          return direct ? {name:line.name, kind:line.kind, direct_amount:direct} :
            {...line, quantity:asDecimal(line.quantity), price:asDecimal(line.price)};
        }),
      };
      const saved = editing ? await api('invoices/' + invoice.id, body, 'PUT') : await api('invoices', body);
      if (editing) flow.editDraft = null;
      if (flow.draft === draft) flow.draft = null;
      notify(t("Invoice-ka waa la kaydiyay.", "Invoice saved."));
      location.hash = '#invoice/' + saved.id;
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
  update();
}

function invoiceRows(invoices) {
  return invoices.map(invoice => `<tr>
    <td><a class="link" href="#invoice/${invoice.id}">${reference(invoice.id)}</a></td>
    <td>${escape(invoice.customer)}${invoice.phone ? `<span class="meta">${escape(invoice.phone)}</span>` : ''}</td>
    <td>${dateLabel(invoice.issue_date)}</td><td class="numeric">${money(invoice.total_cents)}</td>
    <td class="numeric">${money(invoice.total_cents - invoice.paid_cents)}</td><td>${badge(invoice)}</td>
  </tr>`).join('');
}

function invoicesPage(initialSearch = '') {
  main.innerHTML = pageHead(t("Invoice-yada", "Invoices"), t("Raadi invoice ama hubi haraaga macmiilka.", "Find an invoice or check its balance."), newButton()) + `
    <section class="card">
      <form class="tools" id="invoice-search">
        <input type="search" name="q" maxlength="120" aria-label="${t("Raadi invoice", "Search invoices")}" placeholder="${t("Raadi magaca, taleefanka ama lambarka…", "Search by name, phone or invoice number…")}" value="${escape(initialSearch)}">
        <select name="status" aria-label="${t("Xaaladda", "Status")}">
          <option value="">${t("Dhammaan invoice-yada firfircoon", "All active invoices")}</option><option value="paid">${t("Waa la bixiyay", "Paid")}</option>
          <option value="partial">${t("Qayb baa la bixiyay", "Partially paid")}</option><option value="unpaid">${t("Lama bixin", "Unpaid")}</option><option value="deleted">${t('La tirtiray', 'Deleted')}</option>
        </select>
      </form>
      <div id="invoice-list" aria-live="polite"></div>
    </section>`;
  const form = document.querySelector('#invoice-search');
  const list = document.querySelector('#invoice-list');
  let queryNumber = 0;
  let debounce = 0;
  let invoices = [];
  async function refresh(before) {
    const call = ++queryNumber;
    if (!before) list.innerHTML = `<p class="empty" role="status">${t("Invoice-yada waa la soo qaadayaa…", "Loading invoices…")}</p>`;
    const query = new URLSearchParams(new FormData(form));
    if (before) query.set('before', before);
    try {
      const data = await api('invoices?' + query.toString());
      if (call !== queryNumber || !list.isConnected) return;
      invoices = before ? [...invoices, ...data.invoices] : data.invoices;
      list.innerHTML = invoices.length ? `<div class="table-scroll" tabindex="0"><table><thead><tr>
        <th scope="col">Invoice</th><th scope="col">${t("Macmiil", "Customer")}</th><th scope="col">${t("Taariikh", "Date")}</th><th class="numeric" scope="col">${t("Wadarta", "Total")}</th>
        <th class="numeric" scope="col">${t("Haraaga", "Balance due")}</th><th scope="col">${t("Xaaladda", "Status")}</th>
        </tr></thead><tbody>${invoiceRows(invoices)}</tbody></table></div>
        ${data.next ? `<div class="pagination"><button class="button secondary" type="button" data-next="${data.next}">${t("Soo bandhig kuwo kale", "Load more")}</button></div>` : ''}`
        : empty(t("Invoice lama helin", "No invoices found"), t("Samee invoice cusub ama beddel raadinta.", "Try a different search or filter."));
    } catch (failure) {
      if (call === queryNumber) list.innerHTML = `<p class="error" role="alert">${escape(failure.message)}</p>`;
    }
  }
  form.addEventListener('submit', event => { event.preventDefault(); clearTimeout(debounce); refresh(); });
  form.addEventListener('input', () => {
    queryNumber++;
    clearTimeout(debounce);
    debounce = setTimeout(() => refresh(), 180);
  });
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-next]');
    if (button) { button.disabled = true; refresh(button.dataset.next); }
  });
  refresh();
}

function detailPage(invoice) {
  const balance = invoice.total_cents - invoice.paid_cents;
  const canRecordPayment = !invoice.voided_at && balance > 0 && allowed('payment.create');
  const paymentHistory = invoice.payments.length ? `<ul class="payment-list">${invoice.payments.map(payment => `
    <li><div><span class="payment-method">${t(...methods[payment.method])}</span><span class="meta">${dateLabel(payment.paid_on)}</span></div>
        <div class="receipt-link"><strong>${money(payment.amount_cents)}</strong><a class="link" href="#rasiid/${invoice.id}/${payment.id}">${t('Rasiid', 'Receipt')}</a></div></li>`).join('')}</ul>` : `<p class="subtitle">${t("Weli lacag lama diiwaangelin.", "No payments recorded yet.")}</p>`;
  main.innerHTML = pageHead(reference(invoice.id), t("Invoice-ka macmiilka", "Customer invoice"), `
    <button class="button secondary" type="button" id="print-invoice">${t("Daabac ama PDF", "Print or save PDF")}</button>
    ${!invoice.voided_at && allowed('invoice.edit') ? `<a class="button secondary" href="#invoice-edit/${invoice.id}">${t('Wax ka beddel', 'Edit invoice')}</a>` : ''}
    ${!invoice.voided_at && allowed('invoice.void') ? `<button class="button danger" type="button" id="delete-invoice">${t('Tirtir', 'Delete invoice')}</button>` : ''}
    ${canRecordPayment ? `<button class="button primary" type="button" id="new-payment">${t("Diiwaangeli lacag", "Record payment")}</button>` : ''}`,
    `<a class="back" href="#invoice-yada">${t("‹ Invoice-yada", "‹ Invoices")}</a>`) + `
  <div class="detail-grid">
    ${invoicePaper(invoice)}
    <aside class="card panel no-print"><h2>${t("Taariikhda lacagta", "Payment history")}</h2>${paymentHistory}${invoiceOperations(invoice)}</aside>
  </div>`;
  document.querySelector('#print-invoice').addEventListener('click', () => window.print());
  if (canRecordPayment) document.querySelector('#new-payment').addEventListener('click', () => paymentDialog(invoice, balance));
  invoiceOperationHandlers(invoice);
  document.querySelector('#delete-invoice')?.addEventListener('click', () => invoiceVoidDialog(invoice));
}

function actionDialog(title, formContents, label, handler, buttonStyle = 'primary') {
  dialog.innerHTML = `<form class="modal"><h2 id="modal-title">${title}</h2>${formContents}
    <p class="error" role="alert" hidden></p><div class="modal-actions">
      <button type="button" class="button secondary" data-close>${t("Ka noqo", "Cancel")}</button>
      <button type="submit" class="button ${buttonStyle}">${label}</button>
    </div></form>`;
  const form = dialog.querySelector('form');
  form.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    const error = form.querySelector('.error');
    submit.disabled = true;
    error.hidden = true;
    try {
      const after = await handler(Object.fromEntries(new FormData(form)));
      dialog.close();
      if (typeof after === 'function') after();
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });
  dialog.showModal();
  return form;
}

function paymentDialog(invoice, balance) {
  const key = crypto.randomUUID();
  const latest = today();
  actionDialog(t("Diiwaangeli lacag", "Record payment"), `<p class="subtitle">${t('Haraaga hadda waa', 'Current balance')} <strong>${money(balance)}</strong>.</p><div class="fields">
    <label class="field wide"><span>${t("Lacagta la bixiyay ($)", "Payment amount ($)")}</span><input name="amount" inputmode="decimal" maxlength="16" required autofocus></label>
    <label class="field"><span>${t("Habka bixinta", "Payment method")}</span><select name="method">${methodOptions()}</select></label>
    <label class="field"><span>${t("Taariikhda", "Date")}</span><input type="date" name="paid_on" value="${latest}" min="${invoice.issue_date}" max="${latest}" required></label>
  </div>`, t("Kaydi lacagta", "Save payment"), async body => {
    const updated = await api('invoices/' + invoice.id + '/payments', { ...body, amount: asDecimal(body.amount), request_id: key });
    return () => { detailPage(updated); notify(t("Lacagta waa la diiwaangeliyay.", "Payment recorded.")); };
  });
}

function catalogPage(catalog) {
  const manage = allowed('catalog.manage');
  main.innerHTML = pageHead(t("Liiska iibka", "Catalog"), manage ? t("Kaydi magacyada badeecadaha iyo adeegyada aad marar badan iibiso.", "Save products and services you sell often.") : t("Badeecadaha iyo adeegyada la kaydiyay.", "Saved products and services."),
    manage ? `<button type="button" id="add-catalog" class="button primary">${t("＋ Ku dar", "＋ Add item")}</button>` : '') + `
    <section class="card">${catalog.length ? `
      <div class="tools"><input id="catalog-search" type="search" maxlength="120" placeholder="${t("Raadi badeecad ama adeeg…", "Search for a product or service…")}" aria-label="${t("Raadi liiska iibka", "Search catalog")}"></div>
      <div id="catalog-items" aria-live="polite"></div>`
      : empty(t("Liiska iibku waa madhan yahay", "The catalog is empty"), t("Badeecadaha iyo adeegyada la kaydiyay halkan ayay ka muuqdaan.", "Saved products and services will appear here."), allowed('invoice.create') ? `<a class="button secondary" href="#cusub">${t("Samee invoice", "Create invoice")}</a>` : '')}</section>`;
  document.querySelector('#add-catalog')?.addEventListener('click', () => catalogDialog());
  const list = document.querySelector('#catalog-items');
  if (!list) return;
  const search = document.querySelector('#catalog-search');
  function fill() {
    const results = catalog.filter(item => item.name.toLowerCase().includes(search.value.trim().toLowerCase()));
    list.innerHTML = results.length ? `<div class="table-scroll" tabindex="0"><table><thead><tr>
      <th scope="col">${t("Magac", "Name")}</th><th scope="col">${t("Nooc", "Type")}</th><th scope="col">${t("Halbeeg", "Unit")}</th>${manage ? `<th scope="col">${t("Maamul", "Actions")}</th>` : ''}
      </tr></thead><tbody>${results.map(item => `<tr>
        <td><strong>${escape(item.name)}</strong></td><td>${item.kind === 'service' ? t("Adeeg", "Service") : t("Badeecad", "Product")}</td>
        <td>${t(...units[item.unit])}</td>${manage ? `<td class="table-actions">
          <button class="button secondary compact" type="button" data-edit="${item.id}">${t("Wax ka beddel", "Edit")}</button>
          <button class="button danger compact" type="button" data-remove="${item.id}">${t("Ka saar", "Remove")}</button>
        </td>` : ''} </tr>`).join('')}</tbody></table></div>` : empty(t("Wax u dhigma lama helin", "No matches found"), t("Isku day magac kale.", "Try another name."));
  }
  list.addEventListener('click', event => {
    const edit = event.target.closest('[data-edit]');
    const remove = event.target.closest('[data-remove]');
    if (edit) catalogDialog(catalog.find(item => item.id === Number(edit.dataset.edit)));
    if (remove) {
      const item = catalog.find(choice => choice.id === Number(remove.dataset.remove));
      actionDialog(t("Ka saar liiska", "Remove from catalog"), `<p>${t('Ma ka saaraysaa liiska iibka', 'Remove this item from the catalog')}: <strong>${escape(item.name)}</strong>?</p>`, t("Ka saar", "Remove"), async () => {
        await api('catalog/' + item.id, {}, 'DELETE');
        return () => { notify(t("Waa laga saaray liiska.", "Item removed from the catalog.")); render(); };
      }, 'danger');
    }
  });
  search.addEventListener('input', fill);
  fill();
}

function catalogDialog(existing = {}) {
  const kind = existing.kind || 'product';
  const form = actionDialog(existing.id ? t("Wax ka beddel", "Edit") : t("Ku dar badeecad ama adeeg", "Add a product or service"), `<div class="fields">
    <label class="field wide"><span>${t("Magaca badeecadda ama adeegga", "Product or service name")}</span><input name="name" maxlength="120" value="${escape(existing.name)}" required autofocus></label>
    <label class="field"><span>${t("Nooca", "Type")}</span><select name="kind"><option value="product">${t("Badeecad", "Product")}</option><option value="service" ${kind === 'service' ? 'selected' : ''}>${t("Adeeg", "Service")}</option></select></label>
    <label class="field"><span>${t("Halbeegga hore", "Default unit")}</span><select name="unit">${unitOptions(kind, existing.unit)}</select></label>
  </div>`, t("Kaydi", "Save"), async body => {
    await api(existing.id ? 'catalog/' + existing.id : 'catalog', body, existing.id ? 'PUT' : 'POST');
    return () => { notify(t("Liiska iibka waa la kaydiyay.", "Catalog item saved.")); render(); };
  });
  form.elements.kind.addEventListener('change', () => {
    form.elements.unit.innerHTML = unitOptions(form.elements.kind.value);
  });
}

function settingsPage(business) {
  updateBusiness(business);
  main.innerHTML = pageHead(t("Dejinta", "Settings"), t("Xogtan waxay ka muuqanaysaa invoice-yada cusub.", "These details appear on new invoices.")) + `
    <form id="settings-form" class="card panel settings-panel">
      <h2>${t("Xogta ganacsiga", "Business details")}</h2><div class="fields">
        <label class="field"><span>${t("Magaca ganacsiga", "Business name")}</span><input name="name" maxlength="120" value="${escape(business.name)}" required></label>
        <label class="field"><span>${t("Taleefan", "Phone")}</span><input name="phone" type="tel" maxlength="35" value="${escape(business.phone)}"></label>
        <label class="field"><span>${t("Cinwaan", "Address")}</span><input name="address" maxlength="220" value="${escape(business.address)}"></label>
        <label class="field"><span>Email</span><input name="email" type="email" maxlength="120" value="${escape(business.email)}"></label>
      </div><p class="error" role="alert" hidden></p><button type="submit" class="button primary">${t("Kaydi xogta", "Save details")}</button>
    </form>`;
  const form = document.querySelector('#settings-form');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    const error = form.querySelector('.error');
    error.hidden = true;
    button.disabled = true;
    try {
      updateBusiness(await api('settings', Object.fromEntries(new FormData(form))));
      notify(t("Xogta ganacsiga waa la kaydiyay.", "Business details saved."));
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
}

function refreshShell(route) {
  document.documentElement.lang = language;
  document.querySelector('.sidebar').setAttribute('aria-label', t('Hagidda', 'Navigation'));
  document.querySelector('#language-switch').setAttribute('aria-label', t('Dooro luqadda', 'Choose language'));
  document.querySelector('#breadcrumb').textContent = t(...sections[route]);
  document.title = t(...sections[route]) + ' · FAAN Logistics ERP';
  document.querySelector('#session-role').textContent = flow.user ? roleLabel(flow.user.role) : '';
  const navRoute = ['cusub', 'invoice', 'invoice-edit', 'rasiid'].includes(route) ? 'invoice-yada' : route === 'gaarsiin' ? 'gaarsiinta' : route;
  for (const link of document.querySelectorAll('[data-route]')) {
    link.querySelector('strong').textContent = t(...sections[link.dataset.route]);
    if (link.dataset.route === navRoute) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  for (const node of document.querySelectorAll('[data-so]')) node.textContent = t(node.dataset.so, node.dataset.en);
  for (const node of document.querySelectorAll('[data-access]')) node.hidden = !allowed(node.dataset.access);
  for (const button of document.querySelectorAll('[data-language]')) button.setAttribute('aria-pressed', String(button.dataset.language === language));
}

async function render() {
  const [fragment, query = ''] = location.hash.slice(1).split('?');
  const [section, id, paymentId] = fragment.split('/');
  if (section === 'main') { main.focus(); return; }
  const route = Object.hasOwn(sections, section) ? section : 'guud';
  if (dialog.open) dialog.close();
  const generation = ++flow.generation;
  refreshShell(route);
  main.innerHTML = `<div class="loading" role="status">${t('Xogta waa la soo qaadayaa…', 'Loading…')}</div>`;
  try {
    const currentUser = await api('session');
    if (generation !== flow.generation) return;
    flow.user = currentUser;
    document.querySelector('.shell').removeAttribute('data-locked');
    refreshShell(route);
    if (restrictedRoutes[route] && !allowed(restrictedRoutes[route])) {
      throw new Error(t('Doorkaagu ma oggola hawshan.', 'Your role does not permit this action.'));
    }
    if (route === 'guud') {
      const data = await api('dashboard');
      if (generation === flow.generation) main.innerHTML = renderDashboard(data);
    }
    if (route === 'cusub' || route === 'invoice-edit') {
      if (route === 'invoice-edit' && !/^[1-9]\d{0,12}$/.test(id || '')) throw new Error(t('Invoice-ka lama helin.', 'Invoice not found.'));
      const [catalog, customers, invoice] = await Promise.all([
        api('catalog').catch(() => []), api('customers').catch(() => []),
        route === 'invoice-edit' ? api('invoices/' + id) : null,
      ]);
      if (invoice?.voided_at) throw new Error(t('Invoice-kan waa la tirtiray.', 'This invoice has been deleted.'));
      if (generation === flow.generation) invoiceEditor(catalog, savedCustomers(customers), invoice);
    }
    if (route === 'invoice-yada') invoicesPage((new URLSearchParams(query).get('q') || '').slice(0, 120));
    if (route === 'invoice') {
      if (!/^[1-9]\d{0,12}$/.test(id || '')) throw new Error(t('Invoice-ka lama helin.', 'Invoice not found.'));
      const invoice = await api('invoices/' + id);
      if (generation === flow.generation) detailPage(invoice);
    }
    if (route === 'rasiid') {
      if (!/^[1-9]\d{0,12}$/.test(id || '') || !/^[1-9]\d{0,12}$/.test(paymentId || '')) {
        throw new Error(t('Rasiidka lama helin.', 'Receipt not found.'));
      }
      const invoice = await api('invoices/' + id);
      if (generation === flow.generation) receiptPage(invoice, Number(paymentId));
    }
    if (route === 'kaydka') {
      const data = await api('stock');
      if (generation === flow.generation) stockPage(data);
    }
    if (route === 'kharashyada') {
      const data = await api('expenses?' + new URLSearchParams(flow.expenseQuery));
      if (generation === flow.generation) expensesPage(data);
    }
    if (route === 'deymaha') {
      const data = await api('receivables');
      if (generation === flow.generation) debtPage(data);
    }
    if (route === 'gaarsiinta') {
      const data = await api('deliveries');
      if (generation === flow.generation) deliveryPage(data);
    }
    if (route === 'gaarsiin') {
      if (!/^[1-9]\d{0,12}$/.test(id || '')) throw new Error(t('Invoice-ka lama helin.', 'Invoice not found.'));
      const data = await api('invoices/' + id + '/delivery');
      if (generation === flow.generation) deliveryDetailPage(data);
    }
    if (route === 'liiska') {
      const catalog = await api('catalog');
      if (generation === flow.generation) catalogPage(catalog);
    }
    if (route === 'macaamiisha') customerPage();
    if (route === 'statement') {
      if (!/^[ci][1-9]\d{0,12}$/.test(id || '')) throw new Error(t('Macmiilka lama helin.', 'Customer not found.'));
      const data = await api('customer-statements/' + id + '?' + query);
      if (generation === flow.generation) customerStatementPage(data, id);
    }
    if (route === 'expenses-print') {
      const data = await api('expenses?' + query);
      if (generation === flow.generation) expensesPrint(data);
    }
    if (route === 'expense-voucher') {
      if (!/^[1-9]\d{0,12}$/.test(id || '')) throw new Error(t('Kharashka lama helin.', 'Expense not found.'));
      const data = await api('expenses/' + id);
      if (generation === flow.generation) expensesPrint(data, data.entry);
    }
    if (route === 'dejinta') {
      const settings = await api('settings');
      if (generation === flow.generation) settingsPage(settings);
    }
    if (route === 'shaqaalaha') {
      const users = await api('users');
      if (generation === flow.generation) staffPage(users);
    }
    if (route === 'warbixinnada') {
      const query = new URLSearchParams(flow.reportQuery || reportRange('monthly'));
      const report = await api('reports?' + query);
      if (generation === flow.generation) reportsPage(report);
    }
  } catch (failure) {
    if (generation === flow.generation && failure.code === 'install_required') {
      document.querySelector('.shell').setAttribute('data-locked', '');
      main.innerHTML = `<section class="card staff-login">${faanLogo('login-logo')}
        <h1>${t('Rakibidda FAAN ERP', 'Set up FAAN ERP')}</h1>
        <p class="subtitle">${escape(failure.message)}</p>
        <a class="button primary" href="install.php">${t('Fur rakibidda', 'Open setup')}</a></section>`;
      return;
    }
    if (generation === flow.generation && failure.code === 'staff_login') {
      flow.user = null;
      refreshShell(route);
      staffLoginPage();
      return;
    }
    if (generation === flow.generation) {
      main.innerHTML = `<div class="card panel"><h1>${t('Xogta lama soo qaadin', 'Data could not be loaded')}</h1>
        <p class="error" role="alert">${escape(failure.message)}</p><button class="button secondary" id="retry">${t('Mar kale isku day', 'Try again')}</button></div>`;
      document.querySelector('#retry').addEventListener('click', render);
    }
  }
  if (generation === flow.generation) {
    if (flow.rendered && (document.activeElement === document.body || document.activeElement.closest('.nav,.topbar'))) {
      main.focus();
      scrollTo(0, 0);
    }
    flow.rendered = true;
  }
}

document.querySelectorAll('[data-language]').forEach(button => {
  button.addEventListener('click', () => {
    if (button.dataset.language === language) return;
    storeLanguage(button.dataset.language);
    toast.hidden = true;
    if (location.hash === '#main') history.replaceState(null, '', '#guud');
    render();
  });
});
document.querySelector('#staff-signout').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await api('staff-logout', {});
    flow.user = null;
    flow.draft = null;
    render();
  } catch (failure) {
    notify(failure.message);
  } finally {
    button.disabled = false;
  }
});
window.addEventListener('hashchange', render);
render();
