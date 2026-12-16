import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import 'qr_matrix_encoder.dart';

/// Generates an on-device printable high-resolution PNG shop QR poster
/// containing Store Name, scannable QR code, store URL, and scan callout.
class QrPosterGenerator {
  static const int posterWidth = 900;
  static const int posterHeight = 1240;

  static Future<Uint8List> generatePosterPng({
    required String storeName,
    required String storeUrl,
    required String scanCaption,
    String brandLabel = 'ParamKirana',
  }) async {
    final matrix = QrMatrixEncoder.encode(storeUrl);

    final recorder = ui.PictureRecorder();
    final canvas = Canvas(
      recorder,
      Rect.fromLTWH(0, 0, posterWidth.toDouble(), posterHeight.toDouble()),
    );

    // Background card
    canvas.drawRect(
      Rect.fromLTWH(0, 0, posterWidth.toDouble(), posterHeight.toDouble()),
      Paint()..color = const Color(0xFFFFFFFF),
    );

    // Top teal header banner
    canvas.drawRect(
      Rect.fromLTWH(0, 0, posterWidth.toDouble(), 230),
      Paint()..color = const Color(0xFF0F766E),
    );

    _drawCenteredText(
      canvas: canvas,
      text: brandLabel.toUpperCase(),
      y: 44,
      maxWidth: posterWidth - 80,
      style: const TextStyle(
        color: Color(0xFFCCFBF1),
        fontSize: 28,
        fontWeight: FontWeight.w700,
        letterSpacing: 3,
      ),
    );

    _drawCenteredText(
      canvas: canvas,
      text: storeName,
      y: 96,
      maxWidth: posterWidth - 80,
      maxLines: 2,
      style: const TextStyle(
        color: Colors.white,
        fontSize: 48,
        fontWeight: FontWeight.w900,
      ),
    );

    // Framed QR box
    const qrBoxSize = 620.0;
    const qrLeft = (posterWidth - qrBoxSize) / 2;
    const qrTop = 290.0;
    final qrRect = RRect.fromRectAndRadius(
      const Rect.fromLTWH(qrLeft, qrTop, qrBoxSize, qrBoxSize),
      const Radius.circular(28),
    );
    canvas.drawRRect(
      qrRect,
      Paint()
        ..color = const Color(0xFF0F766E)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 6,
    );

    // Draw QR modules with 4-module quiet zone inside frame
    const padding = 34.0;
    const innerSize = qrBoxSize - padding * 2;
    const quiet = 4;
    final totalModules = matrix.size + quiet * 2;
    final modulePx = innerSize / totalModules;
    final darkPaint = Paint()..color = const Color(0xFF111827);

    for (var r = 0; r < matrix.size; r++) {
      for (var c = 0; c < matrix.size; c++) {
        if (matrix.isDark(r, c)) {
          canvas.drawRect(
            Rect.fromLTWH(
              qrLeft + padding + (c + quiet) * modulePx,
              qrTop + padding + (r + quiet) * modulePx,
              modulePx + 0.3,
              modulePx + 0.3,
            ),
            darkPaint,
          );
        }
      }
    }

    // Callout text below QR
    _drawCenteredText(
      canvas: canvas,
      text: scanCaption,
      y: 950,
      maxWidth: posterWidth - 80,
      maxLines: 2,
      style: const TextStyle(
        color: Color(0xFF0F766E),
        fontSize: 34,
        fontWeight: FontWeight.w800,
      ),
    );

    // Store URL pill
    final displayUrl = storeUrl.replaceFirst(RegExp(r'^https?://'), '');
    final pillRect = RRect.fromRectAndRadius(
      const Rect.fromLTWH(70, 1055, posterWidth - 140, 92),
      const Radius.circular(18),
    );
    canvas.drawRRect(
      pillRect,
      Paint()..color = const Color(0xFFF0FDFA),
    );
    canvas.drawRRect(
      pillRect,
      Paint()
        ..color = const Color(0xFF99F6E4)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2,
    );

    _drawCenteredText(
      canvas: canvas,
      text: displayUrl,
      y: 1080,
      maxWidth: posterWidth - 180,
      maxLines: 1,
      style: const TextStyle(
        color: Color(0xFF134E4A),
        fontSize: 30,
        fontWeight: FontWeight.w800,
      ),
    );

    final picture = recorder.endRecording();
    final image = await picture.toImage(posterWidth, posterHeight);
    final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    if (byteData == null) {
      throw StateError('Failed to encode QR poster PNG');
    }
    return byteData.buffer.asUint8List();
  }

  static void _drawCenteredText({
    required Canvas canvas,
    required String text,
    required double y,
    required double maxWidth,
    required TextStyle style,
    int maxLines = 1,
  }) {
    final painter = TextPainter(
      text: TextSpan(text: text, style: style),
      textAlign: TextAlign.center,
      textDirection: TextDirection.ltr,
      maxLines: maxLines,
      ellipsis: '…',
    )..layout(maxWidth: maxWidth);

    final dx = (posterWidth - painter.width) / 2;
    painter.paint(canvas, Offset(dx, y));
  }
}
