'use strict';
// Clés de licence et certificats signés.
//  - Clé : « GS-XXXXX-XXXXX-XXXXX-XXXXX », 100 bits aléatoires (base 32 de Crockford, sans I, L, O, U).
//    Seule une empreinte HMAC-SHA-256 (poivre secret côté serveur) est conservée : la clé n'est affichée qu'une fois.
//  - Certificat : état de la licence signé en Ed25519 par le serveur. L'application cliente le vérifie avec la clé
//    publique intégrée : impossible de prolonger une licence ou la période hors ligne en modifiant le fichier local.
const crypto = require('node:crypto');

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function genererCle(prefixe = 'GS') {
  const octets = crypto.randomBytes(13); // 104 bits, 100 utilisés
  let bits = '';
  for (const o of octets) bits += o.toString(2).padStart(8, '0');
  let corps = '';
  for (let i = 0; i < 20; i++) corps += ALPHABET[parseInt(bits.slice(i * 5, i * 5 + 5), 2)];
  return `${prefixe}-${corps.match(/.{5}/g).join('-')}`;
}

// Saisie tolérante : minuscules, espaces, O→0, I/L→1
function normaliserCle(saisie) {
  const s = String(saisie || '').toUpperCase().replace(/\s+/g, '');
  const m = s.match(/^([A-Z]{2,6})-?((?:[0-9A-Z]{5}-?){3}[0-9A-Z]{5})$/);
  if (!m) return null;
  const corps = m[2].replace(/-/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if ([...corps].some((c) => !ALPHABET.includes(c))) return null;
  return `${m[1]}-${corps.match(/.{5}/g).join('-')}`;
}

const empreinteCle = (cle, poivre) => crypto.createHmac('sha256', poivre).update(cle).digest('hex');
const apercuCle = (cle) => `${cle.slice(0, 8)}…${cle.slice(-4)}`;

// Jeton d'installation : secret aléatoire remis une seule fois ; seule son empreinte SHA-256 est stockée
const genererJeton = () => crypto.randomBytes(32).toString('base64url');
const empreinteJeton = (jeton) => crypto.createHash('sha256').update(String(jeton)).digest('hex');
function jetonValide(jeton, empreinte) {
  if (typeof jeton !== 'string' || typeof empreinte !== 'string' || empreinte.length !== 64) return false;
  const a = Buffer.from(empreinteJeton(jeton), 'hex'), b = Buffer.from(empreinte, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Certificat : { charge: base64url(JSON), signature: base64url(Ed25519) }
function signerCertificat(contenu, clePriveePem) {
  const charge = Buffer.from(JSON.stringify(contenu), 'utf8');
  const signature = crypto.sign(null, charge, crypto.createPrivateKey(clePriveePem));
  return { charge: charge.toString('base64url'), signature: signature.toString('base64url') };
}
function verifierCertificat(certificat, clePubliquePem) {
  try {
    const charge = Buffer.from(certificat.charge, 'base64url');
    const ok = crypto.verify(null, charge, crypto.createPublicKey(clePubliquePem), Buffer.from(certificat.signature, 'base64url'));
    return ok ? JSON.parse(charge.toString('utf8')) : null;
  } catch {
    return null;
  }
}

module.exports = { genererCle, normaliserCle, empreinteCle, apercuCle, genererJeton, empreinteJeton, jetonValide, signerCertificat, verifierCertificat };
