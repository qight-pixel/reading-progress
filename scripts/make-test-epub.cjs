/**
 * 造一个「问题 EPUB」来复现线上那个 bug。
 *
 * 结构照抄真实的 EPUB：
 *   - 两个 item 都标了 properties="cover-image"
 *     一个是 XHTML 页面（text/cover.xhtml），一个是真图片（images/image000.jpg）
 *   - <meta name="cover" content="img000"/> 指向真图片
 *
 * 之前取第一个 cover-image（XHTML），把 HTML 当图片存成了封面，
 * 界面上显示成灰色方块，日志报 "Unsupported image type"。
 */
const fs = require('fs')
const path = require('path')
const JSZip = require('jszip')

const out = path.join(__dirname, '.tmp-cover-test.epub')

const CONTAINER = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />
  </rootfiles>
</container>`

const OPF = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>测试书</dc:title>
    <meta name="cover" content="img000"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="cover" href="text/cover.xhtml" media-type="application/xhtml+xml" properties="cover-image"/>
    <item id="img000" href="images/image000.jpg" media-type="image/jpeg" properties="cover-image"/>
    <item id="img001" href="images/image001.jpg" media-type="image/jpeg"/>
  </manifest>
  <spine>
    <itemref idref="nav"/>
  </spine>
</package>`

// 假图片：只是 JPEG 头 + 一些字节，够测魔数识别了
function fakeJpeg(bytes = 64) {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(bytes, 0x20)])
}

const COVER_XHTML = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>封面</title></head>
<body><img src="../images/image001.jpg" alt="cover"/></body></html>`

const NAV = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>目录</title></head><body/></html>`

async function main() {
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip')
  zip.file('META-INF/container.xml', CONTAINER)
  zip.file('OEBPS/content.opf', OPF)
  zip.file('OEBPS/nav.xhtml', NAV)
  zip.file('OEBPS/text/cover.xhtml', COVER_XHTML)
  zip.file('OEBPS/images/image000.jpg', fakeJpeg(4096))
  zip.file('OEBPS/images/image001.jpg', fakeJpeg(2048))

  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  fs.writeFileSync(out, buf)
  console.log(`已生成 ${out}（${buf.length} 字节）`)
}

main()
