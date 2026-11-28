// 生成应用图标，输出 build/icon.png
// 用法：swiftc -O -o /tmp/makeicon scripts/MakeIcon.swift && /tmp/makeicon build/icon.png
// 需要 AppKit，输出 1024x1024 PNG。

import Foundation
import AppKit

let args = CommandLine.arguments
guard args.count >= 2 else {
    FileHandle.standardError.write("用法: MakeIcon <输出png路径>\n".data(using: .utf8)!)
    exit(2)
}
let outPath = args[1]

let size = 1024.0
let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: Int(size),
    pixelsHigh: Int(size),
    bitsPerSample: 8,
    samplesPerPixel: 4,
    hasAlpha: true,
    isPlanar: false,
    colorSpaceName: .deviceRGB,
    bytesPerRow: 0,
    bitsPerPixel: 0
)!

NSGraphicsContext.saveGraphicsState()
let ctx = NSGraphicsContext(bitmapImageRep: rep)!
NSGraphicsContext.current = ctx

func roundedRect(_ rect: NSRect, radius: CGFloat) -> NSBezierPath {
    NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius)
}

// --- 背景：圆角方形 + 蓝色渐变 ---
let bgPath = roundedRect(NSRect(x: 0, y: 0, width: size, height: size), radius: size * 0.22)
let bg = NSGradient(colors: [
    NSColor(red: 0.357, green: 0.553, blue: 0.937, alpha: 1),
    NSColor(red: 0.039, green: 0.373, blue: 0.769, alpha: 1)
])!
bg.draw(in: bgPath, angle: -45)

// --- 上半部高光 ---
let gloss = NSGradient(colors: [
    NSColor(white: 1, alpha: 0.28),
    NSColor(white: 1, alpha: 0.0)
])!
gloss.draw(in: roundedRect(NSRect(x: 0, y: size * 0.5, width: size, height: size * 0.5), radius: size * 0.22), angle: 90)

// --- 书本 ---
let bookX = size * 0.22
let bookY = size * 0.26
let bookW = size * 0.56
let bookH = size * 0.46
NSColor.white.setFill()
roundedRect(NSRect(x: bookX, y: bookY, width: bookW, height: bookH), radius: size * 0.04).fill()

// --- 书脊中缝 ---
NSColor(red: 0.039, green: 0.373, blue: 0.769, alpha: 0.35).setFill()
NSRect(x: size / 2 - size * 0.012, y: bookY + size * 0.05, width: size * 0.024, height: bookH - size * 0.1).fill()

// --- 书签带 ---
NSColor(red: 1, green: 0.624, blue: 0.039, alpha: 1).setFill()
NSRect(x: size * 0.66, y: bookY + bookH - size * 0.18, width: size * 0.07, height: size * 0.24).fill()

// --- 底部进度条 ---
let barY = size * 0.12
let barX = size * 0.22
let barW = size * 0.56
NSColor(white: 1, alpha: 0.35).setFill()
roundedRect(NSRect(x: barX, y: barY, width: barW, height: size * 0.05), radius: size * 0.025).fill()
NSColor(red: 0.188, green: 0.820, blue: 0.345, alpha: 1).setFill()
roundedRect(NSRect(x: barX, y: barY, width: barW * 0.62, height: size * 0.05), radius: size * 0.025).fill()

NSGraphicsContext.restoreGraphicsState()

guard let png = rep.representation(using: .png, properties: [:]) else {
    FileHandle.standardError.write("PNG 编码失败\n".data(using: .utf8)!)
    exit(1)
}
try png.write(to: URL(fileURLWithPath: outPath))
print("已生成 \(outPath)")
