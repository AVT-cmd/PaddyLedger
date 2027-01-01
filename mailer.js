const net = require('node:net');
const tls = require('node:tls');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const COMPANY_DEFAULT_EMAIL = 'traderledgeradmin@gmail.com';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

const inr = paise => '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', {
  minimumFractionDigits: 2, maximumFractionDigits: 2
});

const fmtNum = n => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });

const fmtDate = (iso, locale = 'en-IN') => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  } catch { return String(iso).slice(0, 10); }
};

const FESTIVALS = [
  { id: 'new_year', month: 1, day: 1, media: 'fireworks.gif',
    en: 'New Year', te: 'నూతన సంవత్సరం', hi: 'नव वर्ष',
    wishEn: 'Wishing you a prosperous and successful New Year filled with abundance and good harvests.',
    wishTe: 'మీకు మరియు మీ కుటుంబానికి సమృద్ధి, ఆరోగ్యం, మంచి పంటలతో కూడిన నూతన సంవత్సర శుభాకాంక్షలు.',
    wishHi: 'आपको और आपके परिवार को सुख, समृद्धि और अच्छी फसल से भरे नव वर्ष की हार्दिक शुभकामनाएँ।' },
  { id: 'bhogi', month: 1, day: 13, media: 'harvest.gif',
    en: 'Bhogi', te: 'భోగి', hi: 'भोगी',
    wishEn: 'Warm wishes on Bhogi! May the harvest bonfire bring warmth, joy, and new beginnings.',
    wishTe: 'భోగి పండుగ శుభాకాంక్షలు! భోగి మంటల వెలుగులతో మీ జీవితంలో ఆనందం, శుభారంభం కలగాలి.',
    wishHi: 'भोगी पर्व की हार्दिक शुभकामनाएँ! यह उत्सव आपके जीवन में नई ऊर्जा और खुशियाँ लाए।' },
  { id: 'sankranti', month: 1, day: 14, media: 'harvest.gif',
    en: 'Makar Sankranti / Pongal', te: 'మకర సంక్రాంతి', hi: 'मकर संक्रांति / पोंगल',
    wishEn: 'Happy Makar Sankranti & Pongal! Celebrating farmers and the bounty of the harvest season.',
    wishTe: 'రైతు సోదరులకు మరియు వ్యాపారులకు మకర సంక్రాంతి శుభాకాంక్షలు! మీ ఇంట ధాన్యలక్ష్మి సిరులు కురియాలని కోరుకుంటున్నాము.',
    wishHi: 'मकर संक्रांति और पोंगल की हार्दिक शुभकामनाएँ! अच्छी फसल और आपके घर में खुशहाली की कामना करते हैं।' },
  { id: 'republic_day', month: 1, day: 26, media: 'tricolor.gif',
    en: 'Republic Day', te: 'గణతంత్ర దినోత్సవం', hi: 'गणतंत्र दिवस',
    wishEn: 'Happy Republic Day! Saluting the farmers and people who build our nation every day.',
    wishTe: 'గణతంత్ర దినోత్సవ శుభాకాంక్షలు! దేశ ప్రగతికి మూలస్తంభమైన రైతులందరికీ వందనాలు.',
    wishHi: 'गणतंत्र दिवस की हार्दिक शुभकामनाएँ! देश की प्रगति में योगदान देने वाले सभी किसानों को नमन।' },
  { id: 'shivaratri', datesByYear: { 2025: '02-26', 2026: '02-15', 2027: '03-06', 2028: '02-23' }, media: 'devotional.gif',
    en: 'Maha Shivaratri', te: 'మహా శివరాత్రి', hi: 'महाशिवरात्रि',
    wishEn: 'Wishing you peace, strength, and blessings on the auspicious occasion of Maha Shivaratri.',
    wishTe: 'మహా శివరాత్రి పర్వదిన శుభాకాంక్షలు! ఆ పరమేశ్వరుని ఆశీస్సులతో మీకు శాంతి, ఐశ్వర్యం కలగాలి.',
    wishHi: 'महाशिवरात्रि के पावन अवसर पर भगवान शिव की कृपा से आपको शांति और समृद्धि प्राप्त हो।' },
  { id: 'holi', datesByYear: { 2025: '03-14', 2026: '03-04', 2027: '03-22', 2028: '03-11' }, media: 'holi.gif',
    en: 'Holi', te: 'హోలీ', hi: 'होली',
    wishEn: 'Happy Holi! May your year be filled with vibrant colors of joy, harmony, and prosperity.',
    wishTe: 'హోలీ పండుగ శుభాకాంక్షలు! మీ జీవితం ఆనందం మరియు శ్రేయస్సు రంగులతో నిండిపోవాలని కోరుకుంటున్నాము.',
    wishHi: 'होली की हार्दिक शुभकामनाएँ! यह रंगों का त्योहार आपके जीवन में खुशियाँ और समृद्धि लाए।' },
  { id: 'ugadi', datesByYear: { 2025: '03-30', 2026: '03-19', 2027: '04-07', 2028: '03-27' }, media: 'devotional.gif',
    en: 'Ugadi / Gudi Padwa', te: 'ఉగాది', hi: 'उगादि / गुड़ी पड़वा',
    wishEn: 'Happy Ugadi & Gudi Padwa! Wishing you abundant harvests, health, and success in the new year.',
    wishTe: 'శ్రీ ఉగాది శుభాకాంక్షలు! ఈ కొత్త సంవత్సరం మీకు మంచి పంటలు, ఆరోగ్యం మరియు వ్యాపార అభివృద్ధిని అందించాలి.',
    wishHi: 'उगादि और गुड़ी पड़वा की हार्दिक शुभकामनाएँ! नव वर्ष आपके लिए उत्तम फसल और सफलता लाए।' },
  { id: 'ram_navami', datesByYear: { 2025: '04-06', 2026: '03-27', 2027: '04-15', 2028: '04-03' }, media: 'devotional.gif',
    en: 'Sri Rama Navami', te: 'శ్రీ రామ నవమి', hi: 'श्री राम नवमी',
    wishEn: 'Warm greetings on Sri Rama Navami! May righteousness, peace, and prosperity guide your path.',
    wishTe: 'శ్రీ రామ నవమి శుభాకాంక్షలు! సీతారాముల అనుగ్రహంతో మీ కుటుంబంలో సుఖసంతోషాలు వెల్లివిరియాలి.',
    wishHi: 'श्री राम नवमी की हार्दिक शुभकामनाएँ! प्रभु श्री राम की कृपा से आपके जीवन में सुख-शांति बनी रहे।' },
  { id: 'eid_fitr', datesByYear: { 2025: '03-31', 2026: '03-21', 2027: '03-10', 2028: '02-27' }, media: 'crescent.gif',
    en: 'Eid-ul-Fitr', te: 'రంజాన్ (ఈద్-ఉల్-ఫితర్)', hi: 'ईद-उल-फ़ित्र',
    wishEn: 'Eid Mubarak! Wishing you and your family peace, happiness, and abundant blessings.',
    wishTe: 'రంజాన్ శుభాకాంక్షలు! మీకు మరియు మీ కుటుంబానికి శాంతి, సంతోషం మరియు అల్లాహ్ ఆశీస్సులు కలగాలి.',
    wishHi: 'ईद मुबारक! आपको और आपके परिवार को शांति, खुशियाँ और ढेर सारी बरकत मिले।' },
  { id: 'independence_day', month: 8, day: 15, media: 'tricolor.gif',
    en: 'Independence Day', te: 'స్వాతంత్ర్య దినోత్సవం', hi: 'स्वतंत्रता दिवस',
    wishEn: 'Happy Independence Day! Celebrating freedom, unity, and the hardworking spirit of India.',
    wishTe: 'స్వాతంత్ర్య దినోత్సవ శుభాకాంక్షలు! మన దేశ రైతుల మరియు ప్రజల ఐక్యతను గౌరవిద్దాం.',
    wishHi: 'स्वतंत्रता दिवस की हार्दिक शुभकामनाएँ! आइए भारत के किसानों और देश की एकता का सम्मान करें।' },
  { id: 'raksha_bandhan', datesByYear: { 2025: '08-09', 2026: '08-28', 2027: '08-17', 2028: '08-05' }, media: 'devotional.gif',
    en: 'Raksha Bandhan', te: 'రక్షా బంధన్', hi: 'रक्षाबंधन',
    wishEn: 'Happy Raksha Bandhan! Wishing joy, trust, and strong bonds to you and your loved ones.',
    wishTe: 'రక్షా బంధన్ శుభాకాంక్షలు! మీ కుటుంబంలో ఆప్యాయత, ఆనందం మరియు నమ్మకం ఎల్లప్పుడూ కొనసాగాలి.',
    wishHi: 'रक्षाबंधन की हार्दिक शुभकामनाएँ! आपके परिवार में स्नेह, विश्वास और खुशियाँ सदा बनी रहें।' },
  { id: 'janmashtami', datesByYear: { 2025: '08-16', 2026: '09-04', 2027: '08-25', 2028: '08-12' }, media: 'devotional.gif',
    en: 'Sri Krishna Janmashtami', te: 'శ్రీ కృష్ణ జన్మాష్టమి', hi: 'श्री कृष्ण जन्माष्टमी',
    wishEn: 'Happy Janmashtami! May Lord Krishna bless your family and business with prosperity.',
    wishTe: 'శ్రీ కృష్ణ జన్మాష్టమి శుభాకాంక్షలు! ఆ గోపాలకృష్ణుని ఆశీస్సులతో మీకు అపారమైన శ్రేయస్సు కలగాలి.',
    wishHi: 'श्री कृष्ण जन्माष्टमी की हार्दिक शुभकामनाएँ! भगवान कृष्ण की कृपा से आपके परिवार और व्यापार में उन्नति हो।' },
  { id: 'vinayaka_chavithi', datesByYear: { 2025: '08-27', 2026: '09-14', 2027: '09-04', 2028: '08-23' }, media: 'devotional.gif',
    en: 'Vinayaka Chavithi / Ganesh Chaturthi', te: 'వినాయక చవితి', hi: 'गणेश चतुर्थी',
    wishEn: 'Happy Vinayaka Chavithi! May Lord Ganesha remove all obstacles and bring grand success.',
    wishTe: 'వినాయక చవితి శుభాకాంక్షలు! ఆ విఘ్నేశ్వరుని అనుగ్రహంతో మీ పనులన్నీ నిర్విఘ్నంగా పూర్తి కావాలి.',
    wishHi: 'गणेश चतुर्थी की हार्दिक शुभकामनाएँ! भगवान गणेश आपके सभी विघ्न दूर करें और सफलता प्रदान करें।' },
  { id: 'dussehra', datesByYear: { 2025: '10-02', 2026: '10-20', 2027: '10-09', 2028: '09-28' }, media: 'diyas.gif',
    en: 'Dussehra / Vijayadashami', te: 'దసరా / విజయదశమి', hi: 'दशहरा / विजयादशमी',
    wishEn: 'Happy Dussehra & Vijayadashami! Wishing victory, good health, and growth in everything you do.',
    wishTe: 'విజయదశమి శుభాకాంక్షలు! మీ ప్రతి ప్రయత్నంలో విజయం, ఆరోగ్యం మరియు అభివృద్ధి కలగాలని కోరుకుంటున్నాము.',
    wishHi: 'दशहरा और विजयादशमी की हार्दिक शुभकामनाएँ! आपके हर कार्य में विजय, स्वास्थ्य और उन्नति हो।' },
  { id: 'diwali', datesByYear: { 2025: '10-20', 2026: '11-08', 2027: '10-29', 2028: '10-17' }, media: 'diyas.gif',
    en: 'Deepavali / Diwali', te: 'దీపావళి', hi: 'दीपावली / दिवाली',
    wishEn: 'Happy Deepavali! May the festival of lights brighten your home and bring prosperity to your trade.',
    wishTe: 'దీపావళి శుభాకాంక్షలు! ఈ వెలుగుల పండుగ మీ ఇంట ఆనందం మరియు వ్యాపారంలో అపార లాభాలను తీసుకురావాలి.',
    wishHi: 'दीपावली की हार्दिक शुभकामनाएँ! दीपों का यह पर्व आपके घर में उजियारा और व्यापार में समृद्धि लाए।' },
  { id: 'kartika_purnima', datesByYear: { 2025: '11-05', 2026: '11-24', 2027: '11-14', 2028: '11-02' }, media: 'diyas.gif',
    en: 'Kartika Purnima', te: 'కార్తీక పౌర్ణమి', hi: 'कार्तिक पूर्णिमा',
    wishEn: 'Warm wishes on Kartika Purnima! May peace, light, and blessings shine upon you.',
    wishTe: 'కార్తీక పౌర్ణమి శుభాకాంక్షలు! కార్తీక దీపాల వెలుగులతో మీ జీవితంలో శాంతి మరియు శ్రేయస్సు కలగాలి.',
    wishHi: 'कार्तिक पूर्णिमा की हार्दिक शुभकामनाएँ! यह पावन दिन आपके जीवन में शांति और प्रकाश लाए।' },
  { id: 'christmas', month: 12, day: 25, media: 'christmas.gif',
    en: 'Christmas', te: 'క్రిస్మస్', hi: 'क्रिसमस',
    wishEn: 'Merry Christmas! Wishing you warmth, peace, and joyful celebrations with family and friends.',
    wishTe: 'క్రిస్మస్ శుభాకాంక్షలు! మీకు మరియు మీ కుటుంబానికి శాంతి, సంతోషం మరియు ప్రేమతో కూడిన వేడుకలు జరగాలి.',
    wishHi: 'क्रिसमस की हार्दिक शुभकामनाएँ! आपको और आपके परिवार को शांति, खुशियाँ और मंगलमय पर्व की बधाई।' }
];

function istDateParts(date = new Date()) {
  const ist = new Date(date.getTime() + 5.5 * 3600000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const day = ist.getUTCDate();
  const mmdd = String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  return { year, month, day, mmdd, ymd: year + '-' + mmdd };
}

function getTodayFestival(date = new Date()) {
  const { year, month, day, mmdd } = istDateParts(date);
  return FESTIVALS.find(f => (f.month === month && f.day === day) || (f.datesByYear && f.datesByYear[year] === mmdd)) || null;
}

function encodeMimeHeader(str) {
  const s = String(str ?? '');
  return /^[\x20-\x7E]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=';
}

function wrapBase64(b64) {
  const lines = [];
  for (let i = 0; i < b64.length; i += 76) lines.push(b64.slice(i, i + 76));
  return lines.join('\r\n');
}

function sendSmtpEmail(config, { to, subject, html }) {
  const recipients = [...new Set((Array.isArray(to) ? to : [to]).map(x => String(x || '').trim().toLowerCase()).filter(Boolean))];
  if (!recipients.length) return Promise.reject(Error('No valid email recipients.'));
  const host = config.smtpHost || 'smtp.gmail.com';
  const port = Number(config.smtpPort || 465);
  const user = String(config.smtpUser || config.companyEmail || COMPANY_DEFAULT_EMAIL).trim();
  const pass = String(config.smtpPass || '').replace(/\s+/g, '');
  const from = String(config.companyEmail || user || COMPANY_DEFAULT_EMAIL).trim();
  if (!user || !pass) return Promise.reject(Error('SMTP credentials are not configured.'));

  let smtpHtml = String(html || '');
  const inlineParts = [];
  const pubDir = path.join(__dirname, 'public');
  const logoPath = path.join(pubDir, 'logo.png');
  if (smtpHtml.includes('src="/logo.png"') && fs.existsSync(logoPath)) {
    smtpHtml = smtpHtml.replaceAll('src="/logo.png"', 'src="cid:paddy-logo"');
    inlineParts.push({ cid: 'paddy-logo', type: 'image/png', name: 'logo.png', data: fs.readFileSync(logoPath) });
  }
  const festMatch = /src="\/festivals\/([a-z0-9_-]+\.gif)"/.exec(smtpHtml);
  if (festMatch) {
    const festPath = path.join(pubDir, 'festivals', festMatch[1]);
    if (fs.existsSync(festPath)) {
      smtpHtml = smtpHtml.replaceAll('src="/festivals/' + festMatch[1] + '"', 'src="cid:festival-media"');
      inlineParts.push({ cid: 'festival-media', type: 'image/gif', name: festMatch[1], data: fs.readFileSync(festPath) });
    }
  }

  let mime;
  if (inlineParts.length) {
    const boundary = 'paddy_' + crypto.randomBytes(12).toString('hex');
    const chunks = [
      'From: ' + encodeMimeHeader('PaddyLedger') + ' <' + from + '>',
      'To: ' + recipients.join(', '),
      'Subject: ' + encodeMimeHeader(subject),
      'Date: ' + new Date().toUTCString(),
      'MIME-Version: 1.0',
      'Content-Type: multipart/related; boundary="' + boundary + '"',
      '',
      '--' + boundary,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(Buffer.from(smtpHtml, 'utf8').toString('base64'))
    ];
    for (const part of inlineParts) {
      chunks.push(
        '--' + boundary,
        'Content-Type: ' + part.type + '; name="' + part.name + '"',
        'Content-Transfer-Encoding: base64',
        'Content-ID: <' + part.cid + '>',
        'Content-Disposition: inline; filename="' + part.name + '"',
        '',
        wrapBase64(part.data.toString('base64'))
      );
    }
    chunks.push('--' + boundary + '--', '');
    mime = chunks.join('\r\n');
  } else {
    mime = [
      'From: ' + encodeMimeHeader('PaddyLedger') + ' <' + from + '>',
      'To: ' + recipients.join(', '),
      'Subject: ' + encodeMimeHeader(subject),
      'Date: ' + new Date().toUTCString(),
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(Buffer.from(smtpHtml, 'utf8').toString('base64')),
      ''
    ].join('\r\n');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let buffer = '';
    let socket;
    const waiters = [];
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      try { if (socket && !socket.destroyed) socket.end(); } catch {}
      if (err) reject(err); else resolve(val);
    };
    const attach = sock => {
      socket = sock;
      socket.setTimeout(15000, () => finish(Error('SMTP connection timed out.')));
      socket.on('error', err => finish(err));
      socket.on('data', chunk => {
        buffer += chunk.toString('utf8');
        while (true) {
          const nl = buffer.indexOf('\r\n');
          if (nl === -1) break;
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 2);
          if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
            const w = waiters.shift();
            if (w) w.resolve(line);
          } else if (line.length > 3 && line[3] === '-') {
            continue;
          }
        }
      });
    };
    const waitReply = () => new Promise((res, rej) => {
      waiters.push({ resolve: res, reject: rej });
    });
    const sendCmd = async (cmd, okPrefix) => {
      if (cmd !== null) socket.write(cmd + '\r\n');
      const reply = await waitReply();
      if (okPrefix && !okPrefix.some(p => reply.startsWith(p))) {
        throw Error('SMTP error: ' + reply);
      }
      return reply;
    };

    const run = async () => {
      if (port === 465) {
        await new Promise((res, rej) => {
          const s = tls.connect({ host, port, servername: host }, res);
          s.once('error', rej);
          attach(s);
        });
      } else {
        await new Promise((res, rej) => {
          const s = net.connect({ host, port }, res);
          s.once('error', rej);
          attach(s);
        });
      }
      await sendCmd(null, ['220']);
      await sendCmd('EHLO paddyledger.local', ['250']);
      if (port !== 465) {
        await sendCmd('STARTTLS', ['220']);
        await new Promise((res, rej) => {
          const secure = tls.connect({ socket, servername: host }, res);
          secure.once('error', rej);
          buffer = '';
          attach(secure);
        });
        await sendCmd('EHLO paddyledger.local', ['250']);
      }
      await sendCmd('AUTH LOGIN', ['334']);
      await sendCmd(Buffer.from(user, 'utf8').toString('base64'), ['334']);
      await sendCmd(Buffer.from(pass, 'utf8').toString('base64'), ['235']);
      await sendCmd('MAIL FROM:<' + from + '>', ['250']);
      for (const rcpt of recipients) await sendCmd('RCPT TO:<' + rcpt + '>', ['250', '251']);
      await sendCmd('DATA', ['354']);
      socket.write(mime.replace(/\r\n\./g, '\r\n..') + '\r\n.\r\n');
      await sendCmd(null, ['250']);
      try { await sendCmd('QUIT', ['221']); } catch {}
      finish(null, { accepted: recipients });
    };
    run().catch(err => finish(err));
  });
}

function langRowsHtml(rows, lang) {
  if (!rows || !rows.length) return '';
  return '<table style="width:100%;border-collapse:collapse;margin-top:12px;font-size:13px">' +
    rows.map(r => {
      const label = lang === 'te' ? r.labelTe : lang === 'hi' ? r.labelHi : r.labelEn;
      return '<tr><td style="padding:8px 10px;border-bottom:1px solid #e6ece0;color:#536658;width:44%">' + esc(label) +
        '</td><td style="padding:8px 10px;border-bottom:1px solid #e6ece0;color:#1d3326;font-weight:700;text-align:right">' + esc(r.value) + '</td></tr>';
    }).join('') + '</table>';
}

function buildTrilingualEmail({ companyName, viewUrl, senderEmail, heroGif, heroAlt, en, te, hi, rows = [] }) {
  const from = senderEmail || COMPANY_DEFAULT_EMAIL;
  const section = (code, badge, data, accent) =>
    '<div id="lang-' + code + '" data-lang-card="' + code + '" style="background:#ffffff;border:1px solid #dfe6d8;border-top:4px solid ' + accent + ';border-radius:14px;padding:18px 20px;margin:14px 0">' +
      '<div style="font-size:11px;font-weight:700;letter-spacing:.9px;text-transform:uppercase;color:' + accent + ';margin-bottom:6px">' + esc(badge) + '</div>' +
      '<h2 style="margin:0 0 8px;font-size:18px;color:#183e30">' + esc(data.title) + '</h2>' +
      '<p style="margin:0;font-size:14px;line-height:1.55;color:#2f4437">' + esc(data.message) + '</p>' +
      langRowsHtml(rows, code) +
    '</div>';

  const pill = (href, code, label, bg, fg) =>
    '<a href="' + href + '" data-email-lang="' + code + '" style="display:inline-block;padding:8px 14px;margin:4px 6px 4px 0;border-radius:999px;background:' + bg + ';color:' + fg + ';text-decoration:none;font-size:13px;font-weight:700;border:1px solid #cfe0be">' + esc(label) + '</a>';

  const heroHtml = heroGif
    ? '<div style="margin:14px 0;border-radius:16px;overflow:hidden;border:1px solid #dfe6d8;background:#183e30">' +
        '<img src="' + esc(heroGif) + '" alt="' + esc(heroAlt || en.title) + '" style="width:100%;display:block;height:auto">' +
      '</div>'
    : '';

  const html =
    '<div style="background:#f4f5f0;padding:24px 12px;font-family:Inter,Segoe UI,Arial,sans-serif;color:#20362b">' +
      '<div style="max-width:640px;margin:0 auto">' +
        '<div style="background:#183e30;color:#ffffff;border-radius:16px;padding:20px 22px">' +
          '<table style="width:100%;border-collapse:collapse"><tr>' +
            '<td style="width:58px;vertical-align:top;padding-right:12px">' +
              '<img src="/logo.png" alt="PaddyLedger" width="46" height="46" style="display:block;border-radius:12px;border:1px solid #d8eb9c55">' +
            '</td>' +
            '<td style="vertical-align:middle">' +
              '<div style="font-size:11px;letter-spacing:1.6px;text-transform:uppercase;color:#d8eb9c;font-weight:700">PaddyLedger · ' + esc(companyName || 'Automated Service') + '</div>' +
              '<div style="font-size:21px;font-weight:700;margin-top:4px">' + esc(en.title) + '</div>' +
            '</td>' +
          '</tr></table>' +
          '<div style="margin-top:12px">' +
            pill('#lang-en', 'en', 'English', '#d8eb9c', '#183e30') +
            pill('#lang-te', 'te', 'తెలుగు', '#ffffff', '#183e30') +
            pill('#lang-hi', 'hi', 'हिन्दी', '#ffffff', '#183e30') +
            pill('#lang-en', 'all', 'All 3', '#23503c', '#e6efdf') +
          '</div>' +
          (viewUrl ? '<div style="margin-top:10px"><a href="' + esc(viewUrl) + '" style="color:#d8eb9c;font-size:12px;font-weight:600;text-decoration:underline">Switch Language Online / ఆన్‌లైన్‌లో భాష మార్చండి / ऑनलाइन भाषा बदलें →</a></div>' : '') +
        '</div>' +
        heroHtml +
        section('en', 'English', en, '#183e30') +
        section('te', 'తెలుగు (Telugu)', te, '#3d6f60') +
        section('hi', 'हिन्दी (Hindi)', hi, '#b88228') +
        '<div style="text-align:center;font-size:12px;color:#66766b;padding:12px 8px">' +
          'PaddyLedger Automated Notification Service · ' + esc(from) +
        '</div>' +
      '</div>' +
    '</div>';

  return {
    subject: en.subject + ' | ' + te.subject + ' | ' + hi.subject,
    html
  };
}

function purchaseRows(p) {
  const rows = [
    { labelEn: 'Purchase ID', labelTe: 'కొనుగోలు నంబర్', labelHi: 'खरीद नंबर', value: '#' + p.id },
    { labelEn: 'Farmer', labelTe: 'రైతు', labelHi: 'किसान', value: p.farmer + ' (' + p.location + ')' },
    { labelEn: 'Variety & Quantity', labelTe: 'రకం & పరిమాణం', labelHi: 'किस्म और मात्रा', value: p.variety + ' · ' + fmtNum(p.bags) + ' bags + ' + fmtNum(p.extraKg) + ' kg (' + fmtNum(p.quintals) + ' qtl)' },
    { labelEn: 'Rate / Quintal', labelTe: 'ధర / క్వింటాల్', labelHi: 'भाव / क्विंटल', value: inr(Math.round(p.price * 100)) },
    { labelEn: 'Gross Purchase Value (GPV)', labelTe: 'మొత్తం కొనుగోలు విలువ (GPV)', labelHi: 'सकल खरीद मूल्य (GPV)', value: inr(p.gross) },
    ...(Number(p.cash || 0) > 0 ? [{
      labelEn: p.ccOnGpv ? 'CC (on GPV)' : 'CC (Installments)',
      labelTe: p.ccOnGpv ? 'CC (GPV పై)' : 'CC (విడతలు)',
      labelHi: p.ccOnGpv ? 'CC (GPV पर)' : 'CC (किस्तें)',
      value: inr(p.cash)
    }] : []),
    { labelEn: 'Net Payable', labelTe: 'నికర చెల్లింపు', labelHi: 'शुद्ध देय राशि', value: inr(p.net) },
    { labelEn: 'Paid So Far', labelTe: 'చెల్లించిన మొత్తం', labelHi: 'अब तक भुगतान', value: inr(p.paid) },
    { labelEn: 'Balance Due', labelTe: 'మిగిలిన బకాయి', labelHi: 'शेष राशि', value: inr(p.due) }
  ];
  if (Array.isArray(p.installments) && p.installments.length) {
    rows.push({
      labelEn: 'Installments', labelTe: 'విడతలు', labelHi: 'किस्तें',
      value: p.installments.map(i => '#' + i.seq + ' ' + i.status + ' ' + fmtDate(i.scheduledAt) + ': ' + inr(i.amount) + (i.ccApplicable ? ' (CC ' + fmtNum(i.ccPercent) + '%)' : '')).join(' | ')
    });
  } else if (Array.isArray(p.commitments) && p.commitments.length) {
    rows.push({
      labelEn: 'Scheduled Settlements', labelTe: 'గడువు విడతలు', labelHi: 'निर्धारित किस्तें',
      value: p.commitments.map(c => fmtDate(c.dueAt) + ': ' + inr(c.amount)).join(' | ')
    });
  } else if (p.dueAt && p.due > 0) {
    rows.push({ labelEn: 'Due Date', labelTe: 'గడువు తేదీ', labelHi: 'देय तिथि', value: fmtDate(p.dueAt) });
  }
  return rows;
}

function purchaseCreatedEmail(p, companyName, viewUrl, senderEmail) {
  return buildTrilingualEmail({
    companyName, viewUrl, senderEmail,
    en: { subject: 'New Purchase #' + p.id + ' - ' + p.farmer, title: 'New paddy purchase recorded',
      message: 'Dear ' + p.farmer + ', your paddy purchase has been recorded by ' + companyName + '. Paid now: ' + inr(p.paid) + '. Balance due: ' + inr(p.due) + '.' },
    te: { subject: 'కొత్త కొనుగోలు #' + p.id, title: 'కొత్త ధాన్యం కొనుగోలు నమోదు చేయబడింది',
      message: 'నమస్కారం ' + p.farmer + ' గారు, ' + companyName + ' ద్వారా మీ ధాన్యం కొనుగోలు నమోదు చేయబడింది. ఇప్పుడు చెల్లించినది: ' + inr(p.paid) + '. మిగిలిన బకాయి: ' + inr(p.due) + '.' },
    hi: { subject: 'नई खरीद #' + p.id, title: 'नई धान खरीद दर्ज की गई',
      message: 'नमस्ते ' + p.farmer + ' जी, ' + companyName + ' द्वारा आपकी धान खरीद दर्ज कर ली गई है। अभी भुगतान: ' + inr(p.paid) + '। शेष राशि: ' + inr(p.due) + '।' },
    rows: purchaseRows(p)
  });
}

function purchaseUpdatedEmail(p, changes, actorName, companyName, viewUrl, senderEmail) {
  return buildTrilingualEmail({
    companyName, viewUrl, senderEmail,
    en: { subject: 'Purchase #' + p.id + ' Updated', title: 'Purchase details updated',
      message: 'Purchase #' + p.id + ' for ' + p.farmer + ' was updated by ' + actorName + ' (' + changes.length + ' field(s) changed). Updated net payable: ' + inr(p.net) + ', balance due: ' + inr(p.due) + '.' },
    te: { subject: 'కొనుగోలు #' + p.id + ' అప్‌డేట్', title: 'కొనుగోలు వివరాలు సవరించబడ్డాయి',
      message: p.farmer + ' గారి కొనుగోలు #' + p.id + ' వివరాలను ' + actorName + ' అప్‌డేట్ చేశారు. కొత్త నికర చెల్లింపు: ' + inr(p.net) + ', మిగిలిన బకాయి: ' + inr(p.due) + '.' },
    hi: { subject: 'खरीद #' + p.id + ' अपडेट', title: 'खरीद विवरण अपडेट किया गया',
      message: p.farmer + ' जी की खरीद #' + p.id + ' को ' + actorName + ' द्वारा अपडेट किया गया। नया शुद्ध देय: ' + inr(p.net) + ', शेष राशि: ' + inr(p.due) + '।' },
    rows: purchaseRows(p)
  });
}

function paymentRecordedEmail(p, payment, actorName, companyName, viewUrl, senderEmail) {
  const rows = [
    { labelEn: 'Payment Amount', labelTe: 'చెల్లించిన మొత్తం', labelHi: 'भुगतान राशि', value: inr(payment.amount) },
    { labelEn: 'Payment Method', labelTe: 'చెల్లింపు పద్ధతి', labelHi: 'भुगतान माध्यम', value: payment.method },
    { labelEn: 'Recorded By', labelTe: 'నమోదు చేసినవారు', labelHi: 'दर्जकर्ता', value: actorName },
    ...purchaseRows(p)
  ];
  return buildTrilingualEmail({
    companyName, viewUrl, senderEmail,
    en: { subject: 'Payment ' + inr(payment.amount) + ' for #' + p.id, title: 'Payment recorded successfully',
      message: 'A payment of ' + inr(payment.amount) + ' via ' + payment.method + ' has been recorded for ' + p.farmer + ' (Purchase #' + p.id + '). Remaining balance: ' + inr(p.due) + '.' },
    te: { subject: 'చెల్లింపు ' + inr(payment.amount) + ' (#' + p.id + ')', title: 'చెల్లింపు విజయవంతంగా నమోదు చేయబడింది',
      message: p.farmer + ' గారికి (కొనుగోలు #' + p.id + ') ' + payment.method + ' ద్వారా ' + inr(payment.amount) + ' చెల్లించబడింది. మిగిలిన బకాయి: ' + inr(p.due) + '.' },
    hi: { subject: 'भुगतान ' + inr(payment.amount) + ' (#' + p.id + ')', title: 'भुगतान सफलतापूर्वक दर्ज किया गया',
      message: p.farmer + ' जी के लिए (खरीद #' + p.id + ') ' + payment.method + ' द्वारा ' + inr(payment.amount) + ' का भुगतान दर्ज हुआ। शेष राशि: ' + inr(p.due) + '।' },
    rows
  });
}

function commitmentUpdatedEmail(p, actorName, companyName, viewUrl, senderEmail) {
  const n = (p.commitments || []).length;
  return buildTrilingualEmail({
    companyName, viewUrl, senderEmail,
    en: { subject: 'Settlement Schedule Updated #' + p.id, title: 'Committed payment dates updated',
      message: 'Payment settlement schedule for ' + p.farmer + ' (Purchase #' + p.id + ') was updated by ' + actorName + '. ' + (n ? n + ' date(s) scheduled.' : 'Schedule cleared.') },
    te: { subject: 'చెల్లింపు గడువు తేదీల అప్‌డేట్ #' + p.id, title: 'నిర్ణయించిన చెల్లింపు తేదీలు అప్‌డేట్ చేయబడ్డాయి',
      message: p.farmer + ' గారి కొనుగోలు #' + p.id + ' కోసం చెల్లింపు తేదీలను ' + actorName + ' అప్‌డేట్ చేశారు.' },
    hi: { subject: 'भुगतान तिथि अपडेट #' + p.id, title: 'निर्धारित भुगतान तिथियाँ अपडेट की गईं',
      message: p.farmer + ' जी की खरीद #' + p.id + ' के लिए भुगतान तिथियाँ ' + actorName + ' द्वारा अपडेट की गईं।' },
    rows: purchaseRows(p)
  });
}

function paymentReminderEmail(p, settlement, overdue, companyName, viewUrl, senderEmail) {
  const rows = [
    { labelEn: 'Settlement Due', labelTe: 'చెల్లించాల్సిన విడత', labelHi: 'देय किस्त', value: inr(settlement.amount) },
    { labelEn: 'Due Date', labelTe: 'గడువు తేదీ', labelHi: 'देय तिथि', value: fmtDate(settlement.dueAt) },
    ...purchaseRows(p)
  ];
  return buildTrilingualEmail({
    companyName, viewUrl, senderEmail,
    en: { subject: (overdue ? 'Overdue' : 'Upcoming') + ' Payment Alert #' + p.id, title: overdue ? 'Overdue payment alert' : 'Upcoming payment reminder',
      message: 'Reminder: ' + inr(settlement.amount) + ' for ' + p.farmer + ' (Purchase #' + p.id + ') ' + (overdue ? 'was due on ' : 'is due on ') + fmtDate(settlement.dueAt) + '.' },
    te: { subject: (overdue ? 'గడువు ముగిసిన' : 'రాబోయే') + ' చెల్లింపు హెచ్చరిక #' + p.id, title: overdue ? 'గడువు ముగిసిన చెల్లింపు హెచ్చరిక' : 'రాబోయే చెల్లింపు రిమైండర్',
      message: 'రిమైండర్: ' + p.farmer + ' గారి కొనుగోలు #' + p.id + ' కోసం ' + inr(settlement.amount) + ' చెల్లింపు తేదీ: ' + fmtDate(settlement.dueAt) + '.' },
    hi: { subject: (overdue ? 'अतिदेय' : 'आगामी') + ' भुगतान अलर्ट #' + p.id, title: overdue ? 'समय सीमा पार भुगतान अलर्ट' : 'आगामी भुगतान रिमाइंडर',
      message: 'रिमाइंडर: ' + p.farmer + ' जी की खरीद #' + p.id + ' हेतु ' + inr(settlement.amount) + ' की देय तिथि ' + fmtDate(settlement.dueAt) + ' है।' },
    rows
  });
}

function saleUpdateEmail(sale, payment, actorName, companyName, viewUrl, senderEmail) {
  const rows = [
    { labelEn: 'Dispatch ID', labelTe: 'డిస్పాచ్ నంబర్', labelHi: 'डिस्पैच नंबर', value: '#' + sale.id },
    { labelEn: 'Mill / Buyer', labelTe: 'మిల్లు / కొనుగోలుదారు', labelHi: 'मिल / खरीदार', value: sale.buyer },
    { labelEn: 'Variety & Weight', labelTe: 'రకం & బరువు', labelHi: 'किस्म और वजन', value: sale.variety + ' · ' + fmtNum(sale.quintals) + ' qtl' },
    { labelEn: 'Net Receivable', labelTe: 'నికర రావలసిన మొత్తం', labelHi: 'शुद्ध प्राप्य राशि', value: inr(sale.net) },
    { labelEn: 'Pending', labelTe: 'పెండింగ్', labelHi: 'बकाया', value: inr(sale.due) }
  ];
  if (payment) rows.unshift({ labelEn: 'Receipt Amount', labelTe: 'అందిన మొత్తం', labelHi: 'प्राप्त राशि', value: inr(payment.amount) + ' (' + payment.method + ')' });
  const isPay = Boolean(payment);
  return buildTrilingualEmail({
    companyName, viewUrl, senderEmail,
    en: { subject: (isPay ? 'Mill Receipt ' : 'Mill Dispatch ') + '#' + sale.id, title: isPay ? 'Mill receipt recorded' : 'New mill dispatch recorded',
      message: isPay ? inr(payment.amount) + ' received from ' + sale.buyer + ' (recorded by ' + actorName + '). Pending: ' + inr(sale.due) + '.' : 'Dispatch #' + sale.id + ' to ' + sale.buyer + ' recorded by ' + actorName + '. Net receivable: ' + inr(sale.net) + '.' },
    te: { subject: (isPay ? 'మిల్లు వసూలు ' : 'మిల్లు డిస్పాచ్ ') + '#' + sale.id, title: isPay ? 'మిల్లు వసూలు నమోదు చేయబడింది' : 'కొత్త మిల్లు డిస్పాచ్ నమోదు చేయబడింది',
      message: isPay ? sale.buyer + ' నుండి ' + inr(payment.amount) + ' అందింది. పెండింగ్: ' + inr(sale.due) + '.' : sale.buyer + ' కు డిస్పాచ్ #' + sale.id + ' నమోదు చేయబడింది. నికర రావలసినది: ' + inr(sale.net) + '.' },
    hi: { subject: (isPay ? 'मिल प्राप्ति ' : 'मिल डिस्पैच ') + '#' + sale.id, title: isPay ? 'मिल प्राप्ति दर्ज की गई' : 'नया मिल डिस्पैच दर्ज किया गया',
      message: isPay ? sale.buyer + ' से ' + inr(payment.amount) + ' प्राप्त हुए। बकाया: ' + inr(sale.due) + '।' : sale.buyer + ' को डिस्पैच #' + sale.id + ' दर्ज हुआ। शुद्ध प्राप्य: ' + inr(sale.net) + '।' },
    rows
  });
}

function subscriptionUpdateEmail(companyName, plan, expires, amountPaise, active, note, viewUrl, senderEmail) {
  const rows = [
    { labelEn: 'Company', labelTe: 'కంపెనీ', labelHi: 'कंपनी', value: companyName },
    { labelEn: 'Plan', labelTe: 'ప్లాన్', labelHi: 'प्लान', value: plan },
    { labelEn: 'Valid Until', labelTe: 'గడువు తేదీ', labelHi: 'वैधता तिथि', value: fmtDate(expires) },
    { labelEn: 'Status', labelTe: 'స్థితి', labelHi: 'स्थिति', value: active ? 'Active' : 'Suspended' }
  ];
  if (amountPaise > 0) rows.push({ labelEn: 'Payment Recorded', labelTe: 'నమోదైన చెల్లింపు', labelHi: 'दर्ज भुगतान', value: inr(amountPaise) });
  return buildTrilingualEmail({
    companyName, viewUrl, senderEmail,
    en: { subject: 'Subscription Update - ' + companyName, title: 'Subscription updated by Admin',
      message: 'Your ' + plan + ' plan is valid until ' + fmtDate(expires) + (amountPaise > 0 ? '. Payment recorded: ' + inr(amountPaise) : '') + (note ? '. Note: ' + note : '.') },
    te: { subject: 'సబ్‌స్క్రిప్షన్ అప్‌డేట్ - ' + companyName, title: 'అడ్మిన్ సబ్‌స్క్రిప్షన్‌ను అప్‌డేట్ చేశారు',
      message: 'మీ ' + plan + ' ప్లాన్ ' + fmtDate(expires) + ' వరకు చెల్లుబాటులో ఉంటుంది.' + (note ? ' గమనిక: ' + note : '') },
    hi: { subject: 'सदस्यता अपडेट - ' + companyName, title: 'एडमिन द्वारा सदस्यता अपडेट की गई',
      message: 'आपका ' + plan + ' प्लान ' + fmtDate(expires) + ' तक मान्य है।' + (note ? ' टिप्पणी: ' + note : '') },
    rows
  });
}

function adminNoticeEmail(companyName, title, message, viewUrl, senderEmail) {
  return buildTrilingualEmail({
    companyName, viewUrl, senderEmail,
    en: { subject: title, title, message },
    te: { subject: title, title: 'అడ్మిన్ ప్రకటన: ' + title, message },
    hi: { subject: title, title: 'एडमिन सूचना: ' + title, message },
    rows: [{ labelEn: 'Company', labelTe: 'కంపెనీ', labelHi: 'कंपनी', value: companyName }]
  });
}

function welcomeEmail(companyName, ownerName, ownerEmail, viewUrl, senderEmail) {
  return buildTrilingualEmail({
    companyName, viewUrl, senderEmail,
    en: { subject: 'Welcome to PaddyLedger', title: 'Welcome to PaddyLedger!',
      message: 'Hello ' + ownerName + ', your trading company "' + companyName + '" is ready with a 14-day free trial. You will automatically receive purchase, payment, and festival notifications.' },
    te: { subject: 'PaddyLedger కి స్వాగతం', title: 'PaddyLedger కి స్వాగతం!',
      message: 'నమస్కారం ' + ownerName + ' గారు, మీ వ్యాపార సంస్థ "' + companyName + '" 14 రోజుల ఉచిత ట్రయల్‌తో సిద్ధంగా ఉంది. కొనుగోలు, చెల్లింపు మరియు పండుగ శుభాకాంక్షలు మీకు ఆటోమేటిక్‌గా అందుతాయి.' },
    hi: { subject: 'PaddyLedger में आपका स्वागत है', title: 'PaddyLedger में आपका स्वागत है!',
      message: 'नमस्ते ' + ownerName + ' जी, आपकी कंपनी "' + companyName + '" 14 दिनों के नि:शुल्क ट्रायल के साथ तैयार है। आपको खरीद, भुगतान और त्योहारों के संदेश स्वतः प्राप्त होंगे।' },
    rows: [
      { labelEn: 'Company', labelTe: 'కంపెనీ', labelHi: 'कंपनी', value: companyName },
      { labelEn: 'Owner Email', labelTe: 'యజమాని ఈమెయిల్', labelHi: 'मालिक ईमेल', value: ownerEmail }
    ]
  });
}

function festivalEmail(festival, companyName, viewUrl, senderEmail) {
  return buildTrilingualEmail({
    companyName, viewUrl, senderEmail,
    heroGif: '/festivals/' + (festival.media || 'diyas.gif'),
    heroAlt: festival.en + ' · ' + festival.te + ' · ' + festival.hi,
    en: { subject: 'Happy ' + festival.en + '!', title: 'Happy ' + festival.en + '!', message: festival.wishEn },
    te: { subject: festival.te + ' శుభాకాంక్షలు!', title: festival.te + ' శుభాకాంక్షలు!', message: festival.wishTe },
    hi: { subject: festival.hi + ' की शुभकामनाएँ!', title: festival.hi + ' की शुभकामनाएँ!', message: festival.wishHi },
    rows: [{ labelEn: 'Warm Regards', labelTe: 'శుభాకాంక్షలతో', labelHi: 'सादर शुभकामनाएँ', value: companyName + ' · PaddyLedger' }]
  });
}

function passwordResetEmail(userName, code, companyName, viewUrl, senderEmail) {
  const rows = [
    { labelEn: 'Verification Code (OTP)', labelTe: 'ధృవీకరణ కోడ్ (OTP)', labelHi: 'सत्यापन कोड (OTP)', value: String(code) },
    { labelEn: 'Valid For', labelTe: 'చెల్లుబాటు సమయం', labelHi: 'वैधता समय', value: '15 minutes' }
  ];
  return buildTrilingualEmail({
    companyName: companyName || 'PaddyLedger Security', viewUrl, senderEmail,
    en: {
      subject: 'Password Reset Verification Code',
      title: 'Verify your password reset',
      message: 'Hello ' + userName + ', use this 6-digit verification code to reset your PaddyLedger password: ' + code + '. This code expires in 15 minutes. If you did not request this, ignore this email.'
    },
    te: {
      subject: 'పాస్‌వర్డ్ రీసెట్ ధృవీకరణ కోడ్',
      title: 'మీ పాస్‌వర్డ్ రీసెట్‌ను ధృవీకరించండి',
      message: 'నమస్కారం ' + userName + ', మీ PaddyLedger పాస్‌వర్డ్‌ను రీసెట్ చేయడానికి ఈ 6 అంకెల కోడ్ ఉపయోగించండి: ' + code + '. ఈ కోడ్ 15 నిమిషాల్లో గడువు ముగుస్తుంది.'
    },
    hi: {
      subject: 'पासवर्ड रीसेट सत्यापन कोड',
      title: 'अपना पासवर्ड रीसेट सत्यापित करें',
      message: 'नमस्ते ' + userName + ', अपना PaddyLedger पासवर्ड रीसेट करने के लिए इस 6 अंकों के कोड का उपयोग करें: ' + code + '। यह कोड 15 मिनट में समाप्त हो जाएगा।'
    },
    rows
  });
}

function manualPaymentSubmittedEmail(companyName, ownerName, pay, viewUrl, senderEmail) {
  const planName = pay.plan || 'Monthly';
  const days = Number(pay.durationDays || 30);
  const maintFee = Number(pay.maintenanceFee ?? 0);
  const rows = [
    { labelEn: 'Company', labelTe: 'కంపెనీ', labelHi: 'कंपनी', value: companyName },
    { labelEn: 'Plan', labelTe: 'ప్లాన్', labelHi: 'प्लान', value: planName + ' (' + days + ' days)' }
  ];
  if (maintFee > 0) {
    rows.push({ labelEn: 'Subscription Fee', labelTe: 'సబ్‌స్క్రిప్షన్ ఫీజు', labelHi: 'सदस्यता शुल्क', value: inr(pay.subscriptionFee) });
    rows.push({ labelEn: 'Maintenance Charges', labelTe: 'నిర్వహణ ఛార్జీలు', labelHi: 'रखरखाव शुल्क', value: inr(maintFee) });
  }
  rows.push(
    { labelEn: 'Total Payable', labelTe: 'మొత్తం చెల్లింపు', labelHi: 'कुल देय राशि', value: inr(pay.amount) },
    { labelEn: 'Payment Mode', labelTe: 'చెల్లింపు విధానం', labelHi: 'भुगतान माध्यम', value: pay.paymentMode },
    { labelEn: 'UTR / Transaction ID', labelTe: 'UTR / లావాదేవీ ID', labelHi: 'UTR / लेनदेन आईडी', value: pay.utrNumber },
    { labelEn: 'Status', labelTe: 'స్థితి', labelHi: 'स्थिति', value: 'Pending Admin Verification' }
  );
  return buildTrilingualEmail({
    companyName, viewUrl, senderEmail,
    en: {
      subject: 'Subscription Payment Submitted - ' + companyName,
      title: 'Manual payment submitted for verification',
      message: 'Hello ' + ownerName + ', we received your manual payment proof for the ' + planName + ' plan (' + inr(pay.amount) + ' via ' + pay.paymentMode + ', UTR: ' + pay.utrNumber + '). Your subscription will be activated/renewed for ' + days + ' days once the admin verifies the bank transfer.'
    },
    te: {
      subject: 'సబ్‌స్క్రిప్షన్ చెల్లింపు సమర్పించబడింది - ' + companyName,
      title: 'ధృవీకరణ కోసం మాన్యువల్ చెల్లింపు అందింది',
      message: 'నమస్కారం ' + ownerName + ' గారు, ' + planName + ' ప్లాన్ కోసం మీ ' + inr(pay.amount) + ' (' + pay.paymentMode + ', UTR: ' + pay.utrNumber + ') చెల్లింపు రుజువు అందింది. అడ్మిన్ బ్యాంక్ లావాదేవీని నిర్ధారించిన తర్వాత ' + days + ' రోజుల పాటు మీ సబ్‌స్క్రిప్షన్ యాక్టివేట్ అవుతుంది.'
    },
    hi: {
      subject: 'सदस्यता भुगतान जमा किया गया - ' + companyName,
      title: 'सत्यापन हेतु मैन्युअल भुगतान प्राप्त हुआ',
      message: 'नमस्ते ' + ownerName + ' जी, ' + planName + ' प्लान के लिए आपका ' + inr(pay.amount) + ' (' + pay.paymentMode + ', UTR: ' + pay.utrNumber + ') का भुगतान विवरण प्राप्त हुआ है। एडमिन द्वारा बैंक लेनदेन की पुष्टि के बाद आपकी सदस्यता ' + days + ' दिनों के लिए सक्रिय/नवीनीकृत हो जाएगी।'
    },
    rows
  });
}

module.exports = {
  COMPANY_DEFAULT_EMAIL, FESTIVALS, istDateParts, getTodayFestival, sendSmtpEmail,
  buildTrilingualEmail, purchaseCreatedEmail, purchaseUpdatedEmail, paymentRecordedEmail,
  commitmentUpdatedEmail, paymentReminderEmail, saleUpdateEmail, subscriptionUpdateEmail,
  adminNoticeEmail, welcomeEmail, festivalEmail, passwordResetEmail, manualPaymentSubmittedEmail
};
