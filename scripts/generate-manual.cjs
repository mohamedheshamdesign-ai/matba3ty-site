// Generate the editable and print editions locally from the reviewed Arabic source.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const { chromium } = require('@playwright/test');
const { Document, Paragraph, TextRun, HeadingLevel, AlignmentType, ImageRun, Header, Footer, PageNumber, Packer, CharacterSet, LevelFormat } = require('../.data/manual-tools/node_modules/docx');
const root = path.resolve(__dirname, '..');
const folder = path.join(root, 'docs/manuals');
const stem = 'Matba3ty-Complete-User-Manual-AR';
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const clean = text => text.replace(/\*\*/g, '');
const images = { 2:'home',3:'catalog',5:'configuration',6:'guide',9:'quotation-request',11:'admin-overview',12:'admin-orders',13:'admin-order-detail',14:'admin-quotations',15:'admin-customers',16:'admin-products',17:'admin-product-create',20:'product',22:'admin-home',26:'admin-production',29:'admin-reports',31:'admin-staff',33:'installation' };
const captions = { home:'الهوية والتنقل والوصول إلى المنتجات',catalog:'بطاقات المنتجات ومسار الاختيار',product:'تفاصيل المنتج وبداية الاختيارات',guide:'دليل الخامات والملفات', 'quotation-request':'بداية طلب التسعير', 'admin-overview':'ملخص العمل اليومي', 'admin-orders':'قائمة الطلبات ومرشحاتها', 'admin-order-detail':'السجل المحدد والإجراء التالي', 'admin-quotations':'مكتب عروض الأسعار', 'admin-customers':'مجموعات العملاء والسجلات', 'admin-products':'الكتالوج وإجراءات المنتج', 'admin-product-create':'الخطوة الأولى من المعالج', 'admin-home':'محرر واجهة المتجر', 'admin-production':'قائمة متابعة الإنتاج', 'admin-reports':'تقرير تشغيلي من بيانات التدريب', 'admin-staff':'الحسابات والصلاحيات', installation:'تعليمات تثبيت تطبيق الويب' };
async function main() {
  if (process.cwd() !== root) throw Error('Run at the project root.');
  const source = fs.readFileSync(path.join(folder, `${stem}.md`), 'utf8');
  const chapters = source.split(/^## /m).slice(1).map((section, i) => ({ n:i+1, title:section.split('\n')[0], body:section.slice(section.indexOf('\n')+1).trim() }));
  if (chapters.length !== 36) throw Error('The manual requires exactly 36 chapters.');
  const manifest = JSON.parse(fs.readFileSync(path.join(folder,'screenshot-manifest.json'),'utf8'));
  for (const name of Object.values(images)) if (!manifest.records.some(record => record.name === name && record.sanitized)) throw Error('Missing verified screenshot.');
  const dataUri = (file, mime) => `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
  const font = dataUri(path.join(root,'public/fonts/arabic-regular.woff2'),'font/woff2');
  const bold = dataUri(path.join(root,'public/fonts/arabic-bold.woff2'),'font/woff2');
  const logo = dataUri(path.join(root,'public/shop/logo.png'),'image/png');
  const pages = [], docChildren = [];
  const run = (text, options={}) => new TextRun({text, rightToLeft:true, font:'IBM Plex Sans Arabic', size:27, ...options});
  const para = (text, options={}) => new Paragraph({bidirectional:true, alignment:AlignmentType.RIGHT, spacing:{after:140,line:440}, children:[run(clean(text))], ...options});
  function addPage(title, content, children, cls='') {
    const number = pages.length + 1;
    pages.push(`<section class="page ${cls}"><header>مطبعتي · دليل الاستخدام والتشغيل</header>${content}<footer><span>ديسمبر ٢٠٢٦ · ${escape(title)}</span><bdi>${number}</bdi></footer></section>`);
    if(docChildren.length) docChildren.push(new Paragraph({pageBreakBefore:true,children:[]}));
    docChildren.push(...children);
  }
  addPage('دليل التشغيل', `<div class="cover-logo"><img src="${logo}" alt="مطبعتي"></div><p class="edition">دليل المالك وفريق العمل</p><h1>كل خطوة<br>من الطلب إلى المراجعة</h1><p>دليل الاستخدام والتشغيل</p><div class="cover-note"><strong>إصدار الإطلاق الأولي</strong><p>الأسعار تقديرية، والطلبات تحتاج تأكيد صاحب المطبعة. لا دفع أو طباعة أو شحن تلقائي.</p><p>٣٦ فصلاً · شاشات فعلية مع بيانات تدريب محجوبة</p></div>`, [new Paragraph({heading:HeadingLevel.TITLE,bidirectional:true,children:[run('مطبعتي — دليل الاستخدام والتشغيل',{bold:true,size:54})]}),para('دليل المالك وفريق العمل · ديسمبر ٢٠٢٦'),para('إصدار الإطلاق الأولي. الأسعار تقديرية والطلبات تحتاج تأكيد صاحب المطبعة. لا دفع أو طباعة أو شحن تلقائي.')], 'cover');
  for(let part=0;part<2;part++) {
    const selection=chapters.slice(part*18,part*18+18);
    addPage('المحتويات',`<h1>المحتويات</h1><p class="muted">${part===0?'الجزء الأول':'الجزء الثاني'} · اختر الفصل للوصول إليه</p><ol class="contents">${selection.map(ch=>`<li><a href="#chapter-${ch.n}">${escape(ch.title)}</a></li>`).join('')}</ol>`,[new Paragraph({heading:HeadingLevel.HEADING_1,bidirectional:true,children:[run('المحتويات',{bold:true,size:42})]}),...selection.map(ch=>para(ch.title))]);
  }
  const annotated = {};
  for(const ch of chapters) {
    const blocks = ch.body.split(/\n\s*\n/).map(block => block.trim()).filter(Boolean);
    const html=blocks.map(block=>{const lines=block.split('\n');if(lines.every(line=>/^\d+\. /.test(line)))return `<ol>${lines.map(line=>`<li>${escape(clean(line.replace(/^\d+\. /,'')))}</li>`).join('')}</ol>`;if(lines.every(line=>/^- /.test(line)))return `<ul>${lines.map(line=>`<li>${escape(clean(line.slice(2)))}</li>`).join('')}</ul>`;return `<p${block.startsWith('**')?' class="tip"':''}>${escape(clean(block))}</p>`;}).join('');
    addPage(ch.title,`<p class="chapter-label">دليل العمل · ${ch.n}</p><h1 id="chapter-${ch.n}">${escape(ch.title)}</h1>${html}`,[new Paragraph({heading:HeadingLevel.HEADING_1,bidirectional:true,children:[run(ch.title,{bold:true,size:42})]}),...blocks.flatMap(block=>block.split('\n').map(line=>para(line.replace(/^\d+\. /,'').replace(/^- /,''),/^\d+\. /.test(line)?{numbering:{reference:`steps-${ch.n}`,level:0}}:/^- /.test(line)?{numbering:{reference:'manual-bullet',level:0}}:{})))]);
    const image=images[ch.n];
    if(image) {
      const input=path.join(folder,'images',image+'.png');
      const meta=await sharp(input).metadata();
      const captured=manifest.records.find(record=>record.name===image);
      const anchor=captured.anchor || {x:40,y:180,width:200,height:40};
       const point=captured.correction
         ? {x:Math.min(meta.width-18,Math.max(18,anchor.x+(['guide','installation','admin-order-detail'].includes(image)?anchor.width-18:Math.min(24,anchor.width/2)))),y:Math.min(meta.height-18,Math.max(18,anchor.y+anchor.height/2))}
         : {x:Math.min(meta.width-25,Math.max(50,anchor.x+12)),y:Math.min(meta.height-25,Math.max(80,anchor.y+12))};
       const marker={x:18,y:captured.correction?Math.max(18,point.y-45):Math.max(80,point.y-45)};
      const markers=`<svg width="${meta.width}" height="${meta.height}" xmlns="http://www.w3.org/2000/svg"><defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7" fill="#ae007d"/></marker></defs><path d="M${marker.x+12},${marker.y+5} L${point.x},${point.y}" stroke="#ae007d" stroke-width="1.5" fill="none" marker-end="url(#arrow)"/><circle cx="${marker.x}" cy="${marker.y}" r="13" fill="#ae007d" stroke="white" stroke-width="2"/><text x="${marker.x}" y="${marker.y+5}" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="15" fill="white">1</text></svg>`;
      const destination=path.join(folder,'images',image+'-annotated.png');
      await sharp(input).composite([{input:Buffer.from(markers)}]).png().toFile(destination);
      annotated[image]=destination;
      const figure=dataUri(destination,'image/png');
      const caption=image==='configuration'?'المقاس والخامة والكمية':image==='product'?'المنتج وملخص التقدير':captions[image];
      const instruction=captured.label || 'راجع اسم القسم والسجل المحدد قبل تنفيذ الإجراء.';
      const scope='معاينة خاصة منشورة ببيانات تدريب؛ حالات الإنتاج والقيم المالية أمثلة محفوظة، وليست عمليات الإطلاق العام الأولي.';
       const imageScale=Math.min(400/meta.width,580/meta.height);
       addPage(caption,`<h2>${escape(caption)}</h2><p class="muted">${scope}</p><figure><img src="${figure}" alt="${escape(caption)}"><figcaption><bdi>1</bdi> ${escape(instruction)}</figcaption></figure>`,[new Paragraph({heading:HeadingLevel.HEADING_2,bidirectional:true,children:[run(caption,{bold:true,size:34})]}),para(scope),new Paragraph({alignment:AlignmentType.CENTER,children:[new ImageRun({type:'png',data:fs.readFileSync(destination),transformation:{width:Math.round(meta.width*imageScale),height:Math.round(meta.height*imageScale)}})]}),para('١ · '+instruction)],'figure-page');
    }
  }
  const css=`@font-face{font-family:Manual;src:url('${font}');font-weight:400}@font-face{font-family:Manual;src:url('${bold}');font-weight:700}@page{size:A4;margin:20mm}*{box-sizing:border-box}html{direction:rtl}body{margin:0;color:#172039;font-family:Manual,sans-serif;font-size:13.5pt;line-height:1.8}.page{height:257mm;position:relative;break-after:page;padding-top:10mm;padding-bottom:15mm}.page:last-child{break-after:auto}header{position:absolute;top:0;inset-inline:0;font-size:10pt;border-bottom:1px solid #dce1ed;color:#46546e;padding-bottom:2mm}footer{position:absolute;bottom:0;inset-inline:0;display:flex;justify-content:space-between;gap:8mm;font-size:9pt;color:#46546e;border-top:1px solid #dce1ed;padding-top:2mm}h1{font-size:24pt;line-height:1.45;margin:5mm 0 7mm}h2{font-size:18pt;margin:3mm 0}p{margin:0 0 4mm}li{margin-bottom:2mm}ol,ul{padding-inline-start:7mm;margin:3mm 0 5mm}.tip{padding:4mm;background:#fff1c7;border-inline-start:1mm solid #e9c94f;font-size:12pt;break-inside:avoid}.muted{font-size:10.5pt;color:#46546e}.chapter-label{color:#ae007d;font-size:11pt;font-weight:700;margin-top:5mm}.contents{list-style:none;padding:0}.contents li{margin:0;border-bottom:1px solid #dce1ed;padding:1mm 0;font-size:12.5pt}.contents a{color:#172039;text-decoration:none}.cover{background:#172039;color:white;padding:18mm 12mm}.cover header{color:white;border-color:#46546e}.cover footer{color:white;border-color:#46546e}.cover-logo img{width:52mm;height:auto}.cover h1{font-size:32pt;line-height:1.6;margin-top:15mm}.edition{color:#58c4d5;margin-top:12mm}.cover-note{background:white;color:#172039;padding:8mm;margin-top:12mm;border-inline-start:2mm solid #ae007d;font-size:13pt}figure{margin:4mm 0;text-align:center}figure img{max-width:120mm;max-height:197mm;width:auto;height:auto;border:1px solid #dce1ed}figcaption{font-size:10.5pt;text-align:start;margin-top:3mm}.figure-page p{margin-bottom:2mm}`;
  for(let index=0;index<pages.length;index++) pages[index]=pages[index].replace(/<a href="#chapter-(\d+)">([^<]+)<\/a>/g,(_,number,title)=>`<a href="#chapter-${number}"><span>${title}</span><bdi>${pages.findIndex(page=>page.includes(`id="chapter-${number}"`))+1}</bdi></a>`);
  const corrections='.contents a{display:flex;justify-content:space-between;gap:5mm}.cover header,.cover footer{inset-inline:12mm}figcaption{font-size:11.5pt}.figure-page .muted{font-size:10pt;line-height:1.6}';
  const html=`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>مطبعتي — دليل الاستخدام والتشغيل</title><style>${css}${corrections}</style><body>${pages.join('')}</body></html>`;
  fs.writeFileSync(path.join(folder,`${stem}.html`),html);
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage();await page.goto('file:///'+path.join(folder,`${stem}.html`).replaceAll('\\','/'));
    await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).map(image=>image.decode()))});
    const overflow=await page.evaluate(()=>Array.from(document.querySelectorAll('.page')).map((page,index)=>({page:index+1,overflow:page.scrollHeight>page.clientHeight+1})).filter(item=>item.overflow));
    if(overflow.length)throw Error('Manual page content exceeds its measured page box: '+overflow.map(item=>item.page).join(','));
    await page.pdf({path:path.join(folder,`${stem}.pdf`),preferCSSPageSize:true,printBackground:true,tagged:true,outline:true});
  } finally {await browser.close()}
  const document=new Document({creator:'Matba3ty',title:'مطبعتي — دليل الاستخدام والتشغيل',description:'دليل تشغيل عربي مع شاشات فعلية محجوبة',
    fonts:[{name:'IBM Plex Sans Arabic',data:fs.readFileSync(path.join(folder,'fonts/IBMPlexSansArabic-Regular.ttf')),bold:fs.readFileSync(path.join(folder,'fonts/IBMPlexSansArabic-Bold.ttf')),characterSet:CharacterSet.ARABIC}],
    numbering:{config:[{reference:'manual-bullet',levels:[{level:0,format:LevelFormat.BULLET,text:'\u2022',alignment:AlignmentType.RIGHT}]},...chapters.map(ch=>({reference:`steps-${ch.n}`,levels:[{level:0,format:LevelFormat.DECIMAL,text:'%1.',alignment:AlignmentType.RIGHT}]}))]},
    styles:{default:{document:{run:{font:'IBM Plex Sans Arabic',size:27},paragraph:{bidirectional:true,spacing:{line:440}}}}},sections:[{properties:{page:{size:{width:11906,height:16838},margin:{top:1134,right:1134,bottom:1134,left:1134}}},headers:{default:new Header({children:[para('مطبعتي · دليل الاستخدام والتشغيل',{spacing:{after:80},children:[run('مطبعتي · دليل الاستخدام والتشغيل',{size:20,color:'46546E'})]})]})},footers:{default:new Footer({children:[new Paragraph({alignment:AlignmentType.CENTER,bidirectional:true,children:[run('مطبعتي · ',{size:20}),new TextRun({children:[PageNumber.CURRENT],font:'IBM Plex Sans Arabic',size:20})]})]})},children:docChildren}]});
  fs.writeFileSync(path.join(folder,`${stem}.docx`),await Packer.toBuffer(document));
  const output={generatedAt:new Date().toISOString(),chapters:36,expectedPdfPages:pages.length,sourceScreenshotOrigin:manifest.records[0].origin,files:{}};
  for(const extension of ['md','pdf','docx']){const data=fs.readFileSync(path.join(folder,`${stem}.${extension}`));output.files[extension]={bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')}}
  fs.writeFileSync(path.join(folder,'generation-report.json'),JSON.stringify(output,null,2));
  console.log(JSON.stringify({chapters:36,pages:pages.length,files:Object.keys(output.files)}));
}
main().catch(error=>{console.error(error.message);process.exitCode=1});
