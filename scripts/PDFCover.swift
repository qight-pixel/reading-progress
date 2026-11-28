// PDFCover.swift
// 用 macOS 原生 PDFKit 把 PDF 首页渲染成 PNG。
// 用法：PDFCover <pdf路径> <输出png路径> [最大边长]
// 成功返回 0，失败返回 1（错误信息输出到 stderr）。

import Foundation
import PDFKit
import AppKit

let args = CommandLine.arguments
guard args.count >= 3 else {
    FileHandle.standardError.write("用法: PDFCover <pdf> <out.png> [maxSize]\n".data(using: .utf8)!)
    exit(2)
}

let pdfPath = args[1]
let outPath = args[2]
let maxSize: CGFloat = args.count >= 4 ? (CGFloat(Double(args[3]) ?? 600)) : 600

guard let document = PDFDocument(url: URL(fileURLWithPath: pdfPath)) else {
    FileHandle.standardError.write("无法打开 PDF: \(pdfPath)\n".data(using: .utf8)!)
    exit(1)
}

guard document.pageCount > 0 else {
    FileHandle.standardError.write("PDF 没有页面\n".data(using: .utf8)!)
    exit(1)
}

guard let page = document.page(at: 0) else {
    FileHandle.standardError.write("无法读取第一页\n".data(using: .utf8)!)
    exit(1)
}

let bounds = page.bounds(for: .mediaBox)
guard bounds.width > 0, bounds.height > 0 else {
    FileHandle.standardError.write("页面尺寸无效\n".data(using: .utf8)!)
    exit(1)
}

// 按最大边长等比缩放
let scale = min(maxSize / bounds.width, maxSize / bounds.height)
let width = max(1, Int(bounds.width * scale))
let height = max(1, Int(bounds.height * scale))

guard let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: width,
    pixelsHigh: height,
    bitsPerSample: 8,
    samplesPerPixel: 4,
    hasAlpha: true,
    isPlanar: false,
    colorSpaceName: .deviceRGB,
    bytesPerRow: 0,
    bitsPerPixel: 0
) else {
    FileHandle.standardError.write("无法创建位图\n".data(using: .utf8)!)
    exit(1)
}

NSGraphicsContext.saveGraphicsState()
guard let context = NSGraphicsContext(bitmapImageRep: rep) else {
    FileHandle.standardError.write("无法创建绘图上下文\n".data(using: .utf8)!)
    exit(1)
}
NSGraphicsContext.current = context

// 铺白底（PDF 页面默认透明）
NSColor.white.setFill()
NSRect(x: 0, y: 0, width: width, height: height).fill()

let target = NSRect(x: 0, y: 0, width: width, height: height)
page.draw(with: .mediaBox, to: context.cgContext)

NSGraphicsContext.restoreGraphicsState()

guard let png = rep.representation(using: .png, properties: [:]) else {
    FileHandle.standardError.write("PNG 编码失败\n".data(using: .utf8)!)
    exit(1)
}

do {
    try png.write(to: URL(fileURLWithPath: outPath))
} catch {
    FileHandle.standardError.write("写入文件失败: \(error)\n".data(using: .utf8)!)
    exit(1)
}

exit(0)
