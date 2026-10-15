/* ═══════════════════════════════════════════════════════════
   DOCUMENTS — en-têtes officiels, impression, exports PDF / Excel / Word
   Partagé par les bulletins et les rapports.
   • PDF   : fichier téléchargé (html2pdf) — repli : fenêtre d'impression
   • Excel : vrai fichier .xlsx mis en forme (ExcelJS) — repli : .xls HTML
   • Word  : .doc (HTML) pour retoucher le rapport
═══════════════════════════════════════════════════════════ */

const Docs = (() => {

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (v, d = 2) => (v === null || v === undefined || isNaN(v)) ? '—' : Number(v).toFixed(d).replace('.', ',');
  const pct = (v, d = 0) => (v === null || v === undefined || isNaN(v)) ? '—' : (v * 100).toFixed(d).replace('.', ',') + '%';
  const today = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; };
  const isoToFr = iso => iso ? iso.split('-').reverse().join('/') : today();

  const CSS = `
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Times New Roman', Georgia, serif; margin: 0; color: #000; font-size: 12px; background: #fff; }
    table { border-collapse: collapse; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    .page { page-break-after: always; }
    .page:last-child { page-break-after: auto; }
    .no-print { }
    @media screen { body { background: #e5e7eb; } .page { background: #fff; margin: 10px auto; padding: 8mm; max-width: 297mm; box-shadow: 0 2px 8px rgba(0,0,0,.2); } }
    @media print { .no-print { display: none !important; } }`;

  /** Styles des rapports (aperçu, impression et PDF) */
  const REPORT_CSS = `
    .rep { background:#fff; color:#000; font-family:'Times New Roman',serif; padding:14px 18px; font-size:12px; }
    .rep table { border-collapse:collapse; } .rep table.grid { width:100%; margin-bottom:6px; }
    .rep table.grid th, .rep table.grid td { border:1px solid #000; padding:3px 6px; }
    .rep table.grid th { background:#ffc000; font-size:10.5px; text-transform:uppercase; text-align:center; font-family:Arial,sans-serif; }
    .rep table.grid td.c { text-align:center; } .rep .grid tr.tot td { background:#ffe699; font-weight:700; }
    .rep table.grid tbody tr:nth-child(even) td { background:#fafafa; } .rep table.grid tr.tot td { background:#ffe699 !important; }
    .rep h1 { font-size:15px; text-align:center; margin:10px 0 4px; text-transform:uppercase; letter-spacing:.3px; }
    .rep h2 { font-size:12.5px; text-align:center; margin:14px 0 4px; text-transform:uppercase; }
    .rep p.sub { text-align:center; margin:0 0 8px; }
    .rep img.ph { width:34px; height:42px; object-fit:cover; display:block; margin:auto; }
    .rep .sig td { vertical-align:top; }`;

  /**
   * En-tête commun à tous les documents, calculé depuis la CONFIGURATION de l'établissement :
   * lignes administratives (Modèles de documents, sinon champs de Paramétrage → École), nom en deux lignes, type, contacts, drapeau, pied de page.
   * Rien n'est propre à une école : une valeur vide n'affiche rien.
   */
  function infoEntete(ecole) {
    const m = { ...DB.defaultModele(), ...(ecole.modele || {}) };
    const c = s => String(s ?? '').trim();
    const gauche = (Array.isArray(m.entete_gauche) && m.entete_gauche.some(c) ? m.entete_gauche : [ecole.ministere, ecole.ire, ecole.dce, ecole.dsse, ecole.quartier_entete]).map(c).filter(Boolean);
    let l1 = c(m.nom_ligne1), l2 = c(m.nom_ligne2);
    if (!l1 && !l2) {
      const nom = c(ecole.nom), d = /^(groupe\s+scolaire|complexe\s+scolaire|collège|college|lycée|lycee|école|ecole|institut|centre)\s+/i.exec(nom);
      l1 = d ? d[1] : ''; l2 = d ? nom.slice(d[0].length) : nom;
    }
    l1 = l1.toUpperCase(); l2 = l2.toUpperCase();
    const ligne2Html = l2.split(/\s+/).filter(Boolean).map(w => (m.initiales_colorees !== false && w.length > 2) ? `<b class="ini">${esc(w[0])}</b>${esc(w.slice(1))}` : esc(w)).join(' ');
    const pied = c(m.pied) || [ecole.prefecture && 'Sis dans commune: ' + ecole.prefecture, ecole.quartier && 'Quartier: ' + ecole.quartier, ecole.telephone && 'Tel: ' + ecole.telephone, ecole.email && 'E-mail: ' + ecole.email].filter(Boolean).join(' / ');
    const drapeau = m.afficher_drapeau && Array.isArray(m.drapeau) ? `<div class="flag">${m.drapeau.map(x => `<i style="background:${esc(x)}"></i>`).join('')}</div>` : '';
    const drapeauImg = m.drapeau_image ? `<img class="flag-img" src="${m.drapeau_image}" alt="">` : '';
    return { modele: m, gauche, ligne1: l1, ligne2: l2, ligne2Html, pill: c(ecole.type_etablissement), tel: c(ecole.telephone), email: c(ecole.email), pied, drapeau, drapeauImg };
  }

  /** En-tête officiel « rapport » (modèle du document rapport statistique) */
  function enteteRapport(ecole, annee) {
    const h = infoEntete(ecole);
    return `
    <table class="hd" style="width:100%;margin-bottom:6px;font-size:11px;">
      <tr>
        <td style="width:36%;vertical-align:top;line-height:1.5;">
          ${h.gauche.map(esc).join('<br>')}${h.gauche.length ? '<br>' : ''}
          ${ecole.nom ? 'ÉTABLISSEMENT : ' + esc(ecole.nom) + '<br>' : ''}
          ${ecole.telephone ? 'TÉL : ' + esc(ecole.telephone) : ''}
        </td>
        <td style="text-align:center;vertical-align:top;">
          <strong>${esc((ecole.modele || {}).republique || '')}</strong><br><em>${esc((ecole.modele || {}).devise_pays || '')}</em>
          ${ecole.logo ? `<div style="margin-top:4px;"><img src="${ecole.logo}" style="height:50px"></div>` : ''}
        </td>
        <td style="width:30%;text-align:right;vertical-align:top;line-height:1.5;">
          <strong>${esc((ecole.nom || '').toUpperCase())}</strong><br>
          SESSION ${esc(annee?.annee || '')}
        </td>
      </tr>
    </table>`;
  }

  /**
   * Bloc de signatures commun à TOUS les documents (bulletins, rapports, fiches de notes) :
   *   Directeur des études à GAUCHE · date au centre · Directeur général à DROITE, en bas du document.
   * approbateur : 'etudes' | 'general' | 'les_deux' (défaut : réglage Modèles de documents). Le(s) responsable(s) approbateur(s) disposent
   * de l'espace « Lu et approuvé » avec ligne de signature ; l'autre garde sa fonction et son nom, sans modifier la mise en page.
   * hauteur : hauteur de l'espace de signature (mm).
   */
  function blocSignatures(ecole, dateIso, { approbateur, hauteur = 15, compact = false } = {}) {
    const m = { ...DB.defaultModele(), ...(ecole.modele || {}) };
    const ok = v => ['etudes', 'general', 'les_deux'].includes(v);
    const ap = ok(approbateur) ? approbateur : (ok(m.approbateur) ? m.approbateur : 'les_deux');
    const bloc = (fonction, nom, approuve, align) => `<td style="width:36%;text-align:${align};vertical-align:top;padding:0 2mm">
        <div style="font-weight:800;text-transform:uppercase">${esc(fonction)}</div>
        ${approuve ? `<div style="font-size:9px;font-style:italic;margin-top:1mm">Lu et approuvé</div><div style="height:${hauteur}mm;border-bottom:1px dotted #000;margin:1mm 0 1mm"></div>`
          : `<div style="height:${hauteur + 5}mm"></div>`}
        <div style="font-weight:700">${esc(nom || '')}</div></td>`;
    const lieu = ecole.ville || m.ville_signature || '';
    return `<table class="sg" style="width:100%;border-collapse:collapse;margin-top:${compact ? 3 : 6}mm;font-size:12px;page-break-inside:avoid;break-inside:avoid"><tr>
      ${bloc(m.fonction_1, ecole.directeur_etudes, ap !== 'general', 'left')}
      <td style="text-align:center;vertical-align:top;width:28%;font-weight:700">${lieu ? esc(lieu) + ', le ' : 'Le '}${esc(isoToFr(dateIso))}</td>
      ${bloc(m.fonction_2, ecole.directeur_general, ap !== 'etudes', 'right')}
    </tr></table>`;
  }
  /** Options <option> du sélecteur d'approbation (valeur vide = réglage par défaut des modèles) */
  function optionsApprobation(courant) {
    const m = { ...DB.defaultModele(), ...(DB.getEcole().modele || {}) };
    const lib = { etudes: 'Directeur des études', general: 'Directeur général', les_deux: 'Les deux' };
    return `<option value="" ${!courant ? 'selected' : ''}>Par défaut (${lib[m.approbateur] || lib.les_deux})</option>` +
      Object.entries(lib).map(([k, v]) => `<option value="${k}" ${courant === k ? 'selected' : ''}>${v}</option>`).join('');
  }
  /** Compatibilité : signatures des rapports */
  function signaturesRapport(ecole, dateIso, opts) { return blocSignatures(ecole, dateIso, opts); }

  /* ── chargement paresseux des bibliothèques d'export : copie LOCALE (dossier lib/) d'abord, puis CDN en secours ── */
  const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/';
  const LIBS = {
    html2canvas: ['lib/html2canvas.min.js', CDN + 'html2canvas/1.4.1/html2canvas.min.js'],
    jspdf:       ['lib/jspdf.umd.min.js', CDN + 'jspdf/2.5.1/jspdf.umd.min.js'],
    exceljs:     ['lib/exceljs.min.js', CDN + 'exceljs/4.4.0/exceljs.min.js']
  };
  const _libs = {};
  const injecter = url => new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = url; s.onload = res; s.onerror = () => { s.remove(); rej(new Error('chargement impossible : ' + url)); };
    document.head.appendChild(s);
  });
  function loadScript(urls, test) {
    urls = [].concat(urls);
    if (test()) return Promise.resolve();
    const cle = urls[0];
    if (_libs[cle]) return _libs[cle];
    return _libs[cle] = (async () => {
      let derniere;
      for (const u of urls) { try { await injecter(u); if (test()) return; } catch (e) { derniere = e; } }
      delete _libs[cle]; throw derniere || new Error('bibliothèque indisponible');
    })();
  }

  /** Ouvre une fenêtre d'aperçu/impression (Ctrl+P → « Enregistrer au format PDF ») */
  function imprimer(title, bodyHTML, extraCss = '', { landscape = false } = {}) {
    const w = window.open('', '_blank', 'width=1100,height=850');
    if (!w) { App.toast('error', 'Fenêtre bloquée', 'Autorisez les fenêtres pop-up pour imprimer.'); return; }
    w.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>${esc(title)}</title>
      <style>${CSS}${landscape ? '@page { size: A4 landscape; margin: 8mm; }' : ''}${extraCss}</style></head><body>
      <div class="no-print" style="position:sticky;top:0;background:#1e3a5f;color:#fff;padding:8px 14px;font:13px sans-serif;display:flex;gap:10px;align-items:center;z-index:9">
        <strong>${esc(title)}</strong><span style="flex:1"></span>
        <span style="opacity:.8">Destination « Enregistrer au format PDF » pour obtenir un PDF</span>
        <button onclick="window.print()" style="padding:6px 14px;cursor:pointer">🖨 Imprimer / PDF</button></div>
      ${bodyHTML}</body></html>`);
    w.document.close(); w.focus();
  }

  /**
   * Génère un VRAI PDF A4 (sans dialogue d'impression), PAGE PAR PAGE :
   *  • chaque élément `.page` (page de garde, classe, bulletin, fiche…) est capturé séparément → pas de limite de taille de canevas, même pour 100 pages ;
   *  • le rendu se fait à l'échelle 1 mm = 1 mm (largeur du conteneur = largeur utile de la feuille) : les mises en page en mm restent exactes ;
   *  • une page plus haute que la feuille est découpée AUX LIMITES DE LIGNES (jamais au milieu d'une ligne de tableau ni d'un graphique) ;
   *  • bibliothèques embarquées (dossier lib/) : fonctionne sans connexion internet.
   * Retourne { blob, pages }. onPage(canvas, i) est un crochet de contrôle (tests).
   */
  async function genererPDF(bodyHTML, css = '', { landscape = false, onPage } = {}) {
    await loadScript(LIBS.html2canvas, () => !!window.html2canvas);
    await loadScript(LIBS.jspdf, () => !!(window.jspdf && window.jspdf.jsPDF));
    const MARGE = 8, A4W = landscape ? 297 : 210, A4H = landscape ? 210 : 297, utileL = A4W - 2 * MARGE, utileH = A4H - 2 * MARGE;
    const W = Math.round(utileL * 96 / 25.4);
    const voile = document.createElement('div');
    voile.style.cssText = 'position:fixed;inset:0;z-index:2001;background:#f1f5f9;display:flex;align-items:center;justify-content:center;font:600 16px system-ui,sans-serif;color:#0f172a';
    voile.innerHTML = '<div style="text-align:center"><div class="spinner" style="margin:0 auto 12px"></div><div id="pdf-prog">Préparation du PDF…</div></div>';
    const cadre = document.createElement('iframe');
    cadre.setAttribute('aria-hidden', 'true');
    cadre.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:1200px;border:0;background:#fff;z-index:2000;`;
    document.body.append(cadre, voile);
    try {
      const doc = cadre.contentDocument;
      doc.open();
      doc.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><style>html,body{margin:0;padding:0;background:#fff} body{width:${W}px} ${REPORT_CSS}${css} .rep{padding:0 !important;background:#fff} .rep .page{box-sizing:border-box;padding:1mm 1mm 3mm;margin:0;box-shadow:none;max-width:none} thead{display:table-header-group} tr{page-break-inside:avoid}</style></head><body><div class="rep">${bodyHTML}</div></body></html>`);
    doc.close();
    const host = doc.body;
      // mise en page stable avant capture (jamais bloquant : chaque attente a un délai maximal)
      const attendre = (p, ms) => Promise.race([Promise.resolve(p), new Promise(r => setTimeout(r, ms))]);
      await new Promise(r => setTimeout(r, 60));
      if (document.fonts?.ready) await attendre(document.fonts.ready, 1500);
      await attendre(Promise.all([...host.querySelectorAll('img')].map(i => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()))), 3000);
      cadre.style.height = Math.max(1200, doc.documentElement.scrollHeight) + 'px';
      let pages = [...host.querySelectorAll('.rep > .page')];
      if (!pages.length) pages = [host.querySelector('.rep')];
      const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: landscape ? 'landscape' : 'portrait', compress: true });
      const info = voile.querySelector('#pdf-prog');
      let premiere = true;
      for (let i = 0; i < pages.length; i++) {
        if (info) info.textContent = `Génération du PDF… page ${i + 1} / ${pages.length}`;
        await new Promise(r => setTimeout(r, 0));                       // laisse l'interface se rafraîchir
        const el = pages[i], echelle = 2;
        const canvas = await window.html2canvas(el, { scale: echelle, useCORS: true, backgroundColor: '#fff', logging: false, windowWidth: W, scrollX: 0, scrollY: 0 });
        if (onPage) onPage(canvas, i);
        const pxParMm = canvas.width / utileL, pageH = Math.floor(utileH * pxParMm);
        const top = el.getBoundingClientRect().top;
        const coupures = [...el.querySelectorAll('tr, figure, h2, .sg, .gr-grid, .ind, .moy, .sect')].map(n => Math.round((n.getBoundingClientRect().bottom - top) * echelle)).filter(v => v > 0).sort((p, q) => p - q);
        let y = 0;
        while (y < canvas.height - 2) {
          let h = Math.min(pageH, canvas.height - y);
          if (y + h < canvas.height - 2) {                               // il faut couper : à la dernière limite de ligne qui tient dans la page
            const c = coupures.filter(v => v > y + pageH * 0.5 && v <= y + pageH);
            if (c.length) h = c[c.length - 1] - y;
          }
          const part = document.createElement('canvas'); part.width = canvas.width; part.height = h;
          const g = part.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, part.width, part.height);
          g.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
          if (!premiere) pdf.addPage(); premiere = false;
          pdf.addImage(part.toDataURL('image/jpeg', 0.95), 'JPEG', MARGE, MARGE, utileL, h / pxParMm);
          y += h;
        }
      }
      return { blob: pdf.output('blob'), pages: pdf.getNumberOfPages() };
    } finally { cadre.remove(); voile.remove(); }
  }

  /** Télécharge un vrai fichier PDF (A4). Repli automatique : fenêtre d'impression. */
  async function exporterPDF(filename, bodyHTML, css = '', { landscape = false } = {}) {
    App.toast('info', 'Génération du PDF…', 'Quelques secondes.', 2500);
    try {
      const r = await genererPDF(bodyHTML, css, { landscape });
      DB.download(r.blob, filename + '.pdf', 'application/pdf');
      App.toast('success', 'PDF téléchargé', `${filename}.pdf — ${r.pages} page(s)`);
      return r;
    } catch (err) {
      console.warn('[IBK] PDF:', err);
      App.toast('warning', 'PDF direct indisponible', 'Ouverture de l\'impression : choisissez « Enregistrer au format PDF ».', 6000);
      imprimer(filename, bodyHTML, REPORT_CSS + css, { landscape });
    }
  }

  /* ── Excel (.xlsx) mis en forme à partir des tableaux du rapport ── */
  const BORDER = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  const cellText = el => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const htmlLines = el => {
    const t = document.createElement('div');
    t.innerHTML = el.innerHTML.replace(/<br\s*\/?>/gi, '\n');
    return t.textContent.split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  };

  async function exporterXLSX(filename, bodyHTML) {
    try {
      await loadScript(LIBS.exceljs, () => !!window.ExcelJS);
    } catch (err) {
      App.toast('warning', 'Excel mis en forme indisponible', 'Export simplifié (.xls) à la place.', 5000);
      return exporterExcel(filename, bodyHTML);
    }
    const doc = new DOMParser().parseFromString(`<body>${bodyHTML}</body>`, 'text/html');
    const pages = [...doc.querySelectorAll('.page')]; if (!pages.length) pages.push(doc.body);
    const wb = new ExcelJS.Workbook(); wb.creator = DB.getEcole().nom || 'Gestion scolaire'; wb.created = new Date();
    const used = new Set();

    pages.forEach((page, pi) => {
      let name = (cellText(page.querySelector('h1') || { textContent: 'Feuille ' + (pi + 1) })).replace(/[\[\]:*?/\\]/g, ' ').slice(0, 28) || 'Feuille ' + (pi + 1);
      while (used.has(name.toLowerCase())) name = name.slice(0, 25) + ' ' + (pi + 1);
      used.add(name.toLowerCase());
      const ws = wb.addWorksheet(name, { views: [{ showGridLines: false }] });

      // largeur du tableau : nombre maximal de colonnes parmi les tableaux de données
      const grids = [...page.querySelectorAll('table.grid')];
      const colCount = (t) => Math.max(...[...t.rows].map(r => [...r.cells].reduce((n, c) => n + (c.colSpan || 1), 0)), 1);
      const ncols = Math.max(8, ...grids.map(colCount));
      const widths = new Array(ncols).fill(8);
      let row = 1;

      const merged = (text, o = {}) => {
        ws.mergeCells(row, 1, row, ncols);
        const c = ws.getCell(row, 1);
        c.value = text; c.font = { name: 'Arial', size: o.size || 10, bold: !!o.bold, italic: !!o.italic };
        c.alignment = { horizontal: o.align || 'center', vertical: 'middle', wrapText: true };
        if (o.height) ws.getRow(row).height = o.height;
        row++;
      };

      [...page.children].forEach(el => {
        const tag = el.tagName;
        if (tag === 'H1') { row++; merged(cellText(el), { size: 14, bold: true, height: 24 }); }
        else if (tag === 'H2') { row++; merged(cellText(el), { size: 11, bold: true, height: 20 }); }
        else if (tag === 'P') merged(cellText(el), { size: 10 });
        else if (tag === 'TABLE' && !el.classList.contains('grid')) {
          // en-tête officiel / signatures : une ligne de texte par cellule de texte
          [...el.rows].forEach(tr => {
            const parts = [...tr.cells].map(td => htmlLines(td));
            const h = Math.max(...parts.map(p => p.length), 1);
            const third = Math.max(1, Math.floor(ncols / parts.length));
            for (let k = 0; k < h; k++) {
              parts.forEach((p, i) => {
                const c1 = i * third + 1, c2 = i === parts.length - 1 ? ncols : (i + 1) * third;
                if (c2 > c1) ws.mergeCells(row, c1, row, c2);
                const c = ws.getCell(row, c1); c.value = p[k] || '';
                c.font = { name: 'Arial', size: 9, bold: k === 0 };
                c.alignment = { horizontal: i === 0 ? 'left' : i === parts.length - 1 ? 'right' : 'center' };
              });
              row++;
            }
          });
          row++;
        } else if (tag === 'TABLE') {
          // tableau de données avec rowspan / colspan
          const grid = [];
          [...el.rows].forEach((tr, r) => {
            grid[r] = grid[r] || []; let c = 0;
            [...tr.cells].forEach(cell => {
              while (grid[r][c]) c++;
              const rs = cell.rowSpan || 1, cs = cell.colSpan || 1;
              for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) { grid[r + i] = grid[r + i] || []; grid[r + i][c + j] = i === 0 && j === 0 ? { cell, rs, cs } : { skip: true }; }
              c += cs;
            });
          });
          const top = row;
          grid.forEach((cells, r) => {
            const tr = el.rows[r]; const isTot = tr?.classList.contains('tot');
            cells.forEach((g, c) => {
              const xc = ws.getCell(top + r, 1 + c);
              xc.border = BORDER;
              if (!g || g.skip) return;
              const cell = g.cell, isTh = cell.tagName === 'TH';
              const img = cell.querySelector('img');
              let val = cellText(cell);
              if (!isTh && cell.classList.contains('c') && /^-?\d+(,\d+)?$/.test(val)) { xc.value = Number(val.replace(',', '.')); xc.numFmt = val.includes(',') ? '0.00' : '0'; }
              else xc.value = val;
              if (g.rs > 1 || g.cs > 1) { ws.mergeCells(top + r, 1 + c, top + r + g.rs - 1, 1 + c + g.cs - 1); }
              xc.font = { name: 'Arial', size: isTh ? 9 : 10, bold: isTh || isTot || cell.querySelector('b,strong') != null };
              xc.alignment = { horizontal: isTh || cell.classList.contains('c') ? 'center' : 'left', vertical: 'middle', wrapText: true };
              if (isTh) xc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC000' } };
              else if (isTot) xc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE699' } };
              else if (r % 2 === 0) xc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F7F7' } };
              if (g.cs === 1) widths[c] = Math.max(widths[c], Math.min(38, Math.ceil(val.length * (isTh ? 0.9 : 1.05)) + 2));
              if (img) {
                try {
                  const id = wb.addImage({ base64: img.src, extension: 'jpeg' });
                  ws.addImage(id, { tl: { col: c + 0.1, row: top + r - 1 + 0.08 }, ext: { width: 34, height: 42 } });
                  ws.getRow(top + r).height = 36;
                } catch { /* image invalide : ignorée */ }
              }
            });
          });
          // fige l'en-tête du premier tableau, répète les titres à l'impression
          row = top + grid.length + 1;
        }
      });
      widths.forEach((w, i) => { ws.getColumn(i + 1).width = Math.max(6, w); });
      ws.pageSetup = { paperSize: 9, orientation: ncols > 9 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
        margins: { left: .4, right: .4, top: .5, bottom: .5, header: .3, footer: .3 }, horizontalCentered: true };
      ws.headerFooter = { oddFooter: '&L' + String(DB.getEcole().nom || '').replace(/&/g, '&&') + '&CPage &P / &N&R&D' };
    });

    const buf = await wb.xlsx.writeBuffer();
    DB.download(buf, filename + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    App.toast('success', 'Excel téléchargé', filename + '.xlsx');
  }

  /** Export Excel simplifié (.xls, HTML) — repli hors connexion */
  function exporterExcel(filename, bodyHTML) {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8"><style>table{border-collapse:collapse}td,th{border:1px solid #000;padding:2px 5px}th{background:#ffc000}</style></head><body>${bodyHTML}</body></html>`;
    DB.download('﻿' + html, filename + '.xls', 'application/vnd.ms-excel;charset=utf-8');
  }
  /** Export Word (.doc, HTML) — pour retoucher le rapport statistique */
  function exporterWord(filename, bodyHTML, landscape = false) {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8"><style>@page Section1{size:${landscape ? '29.7cm 21cm' : '21cm 29.7cm'};margin:1.2cm}div.Section1{page:Section1}${REPORT_CSS}</style></head>
      <body><div class="Section1 rep">${bodyHTML}</div></body></html>`;
    DB.download('﻿' + html, filename + '.doc', 'application/msword;charset=utf-8');
  }

  return { esc, fmt, pct, today, isoToFr, CSS, REPORT_CSS, infoEntete, enteteRapport, signaturesRapport, blocSignatures, optionsApprobation, imprimer, exporterPDF, genererPDF, exporterXLSX, exporterExcel, exporterWord, loadScript };
})();
