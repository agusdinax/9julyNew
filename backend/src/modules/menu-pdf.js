import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';

export function menuPdf(menu) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 28,
      info: { Title: 'Menú del día - 9 de Julio' },
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const left = 28,
      width = doc.page.width - 56,
      labelWidth = 100,
      dayWidth = (width - labelWidth) / 6;
    let y = 28;
    const dateFormat = new Intl.DateTimeFormat('es-AR', {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
    const weekdayFormat = new Intl.DateTimeFormat('es-AR', { weekday: 'long', timeZone: 'UTC' });
    const date = (value) => {
      const day = new Date(`${value}T12:00:00Z`);
      const formatted = dateFormat.formatToParts(day)
        .map(({ type, value }) => type === 'month' ? value[0].toUpperCase() + value.slice(1) : value)
        .join('');
      const weekday = weekdayFormat.format(day);
      return `${weekday[0].toUpperCase() + weekday.slice(1)} ${formatted}`;
    };
    const start = menu.days[0].date;
    const end = menu.days[5].date;
    const startYear = start.slice(0, 4);
    const endYear = end.slice(0, 4);
    const weekLabel = `Semana del ${date(start)}${startYear === endYear ? '' : ' de ' + startYear} al ${date(end)} de ${endYear}`;
    function header() {
      doc
        .font('Helvetica-Bold')
        .fontSize(18)
        .fillColor('#8B013F')
        .text('Menú del día', left, y, { width, align: 'center' });
      y += 26;
      doc
        .font('Helvetica-Bold')
        .fontSize(13)
        .fillColor('#222')
        .text(weekLabel, left, y, { width, align: 'center' });
      y = doc.y + 14;
      doc.image(
        fileURLToPath(new URL('../../../panel/public/logo.png', import.meta.url)),
        left + 8,
        y + 6,
        { fit: [labelWidth - 16, 42], align: 'center' },
      );
      doc.lineWidth(0.6).strokeColor('#777').rect(left, y, labelWidth, 56).stroke();
      menu.days.forEach((d, i) => {
        const x = left + labelWidth + i * dayWidth;
        doc.rect(x, y, dayWidth, 56).stroke();
        doc
          .font('Helvetica-Bold')
          .fontSize(11)
          .text(
            new Intl.DateTimeFormat('es-AR', {
              weekday: 'long',
              day: 'numeric',
              timeZone: 'UTC',
            })
              .formatToParts(new Date(`${d.date}T12:00:00Z`))
              .map(({ type, value }) =>
                type === 'weekday' ? value.charAt(0).toLocaleUpperCase('es-AR') + value.slice(1) : value,
              )
              .join(''),
            x + 5,
            y + 17,
            { width: dayWidth - 10, align: 'center' },
          );
      });
      y += 56;
    }
    header();
    function row(label, cells, shared = false) {
      const cellWidth = shared ? width - labelWidth : dayWidth;
      doc.font('Helvetica').fontSize(10);
      const height = Math.max(
        48,
        doc.heightOfString(label, { width: labelWidth - 14 }) + 18,
        ...cells.map((t) => doc.heightOfString(t || 'A confirmar', { width: cellWidth - 14 }) + 18),
      );
      if (y + height > doc.page.height - 30) {
        doc.addPage();
        y = 28;
        header();
      }
      doc.rect(left, y, labelWidth, height).fillAndStroke('#f7f0f3', '#777');
      doc
        .fillColor('#222')
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(label, left + 7, y + 9, { width: labelWidth - 14, align: 'center' });
      cells.forEach((t, i) => {
        const x = left + labelWidth + i * cellWidth;
        doc.rect(x, y, cellWidth, height).stroke('#777');
        doc
          .fillColor('#222')
          .font('Helvetica')
          .fontSize(10)
          .text(t || 'A confirmar', x + 7, y + 9, { width: cellWidth - 14, align: 'center' });
      });
      y += height;
    }
    for (const [key, label] of [
      ['sandwiches', 'Sándwiches'],
      ['caloric', 'Calórico'],
      ['light', 'Light'],
    ])
      row(
        label,
        menu.days.map((d) => (d.closed ? d.closedLabel : d[key])),
      );
    if (menu.vegetarian) row('Opciones vegetarianas', [menu.vegetarian], true);
    if (menu.salads) row('Opciones ensaladas', [menu.salads], true);
    if (menu.notes) row('Observaciones', [menu.notes], true);
    doc.end();
  });
}
