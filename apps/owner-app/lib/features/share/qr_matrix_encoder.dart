import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';

/// Pure-Dart ISO/IEC 18004 QR Code encoder (Byte mode, Error Correction Level M,
/// Versions 1–6 supporting up to 106 UTF-8 bytes — plenty for `https://paramkirana.in/<slug>`).
class QrMatrix {
  const QrMatrix({
    required this.version,
    required this.size,
    required this.modules,
  });

  final int version;
  final int size;

  /// Row-major boolean grid of length `size * size` (`true` = dark module).
  final List<bool> modules;

  bool isDark(int row, int col) => modules[row * size + col];
}

class _QrVersionSpec {
  const _QrVersionSpec({
    required this.version,
    required this.totalDataCodewords,
    required this.blocks,
    required this.ecPerBlock,
    required this.alignmentCenters,
  });

  final int version;
  final int totalDataCodewords;
  final int blocks;
  final int ecPerBlock;
  final List<int> alignmentCenters;

  int get size => 17 + 4 * version;
  int get dataPerBlock => totalDataCodewords ~/ blocks;
  // Byte mode overhead: 4-bit mode + 8-bit count = 12 bits -> 2 bytes reserved
  int get maxPayloadBytes => totalDataCodewords - 2;
}

class QrMatrixEncoder {
  static const List<_QrVersionSpec> _versionsM = [
    _QrVersionSpec(
      version: 1,
      totalDataCodewords: 16,
      blocks: 1,
      ecPerBlock: 10,
      alignmentCenters: [],
    ),
    _QrVersionSpec(
      version: 2,
      totalDataCodewords: 28,
      blocks: 1,
      ecPerBlock: 16,
      alignmentCenters: [6, 18],
    ),
    _QrVersionSpec(
      version: 3,
      totalDataCodewords: 44,
      blocks: 1,
      ecPerBlock: 26,
      alignmentCenters: [6, 22],
    ),
    _QrVersionSpec(
      version: 4,
      totalDataCodewords: 64,
      blocks: 2,
      ecPerBlock: 18,
      alignmentCenters: [6, 26],
    ),
    _QrVersionSpec(
      version: 5,
      totalDataCodewords: 86,
      blocks: 2,
      ecPerBlock: 24,
      alignmentCenters: [6, 30],
    ),
    _QrVersionSpec(
      version: 6,
      totalDataCodewords: 108,
      blocks: 4,
      ecPerBlock: 16,
      alignmentCenters: [6, 34],
    ),
  ];

  static QrMatrix encode(String text) {
    final bytes = utf8.encode(text);
    final spec = _versionsM.firstWhere(
      (v) => bytes.length <= v.maxPayloadBytes,
      orElse: () => _versionsM.last,
    );
    final safeBytes = bytes.length <= spec.maxPayloadBytes
        ? bytes
        : bytes.sublist(0, spec.maxPayloadBytes);

    final dataCodewords = _buildDataCodewords(safeBytes, spec);
    final allCodewords = _interleaveWithEc(dataCodewords, spec);

    final size = spec.size;
    final baseModules = List<bool>.filled(size * size, false);
    final isFunction = List<bool>.filled(size * size, false);

    _drawFunctionPatterns(baseModules, isFunction, spec);
    _placeDataBits(baseModules, isFunction, size, allCodewords);

    var bestPenalty = 1 << 30;
    var bestModules = baseModules;

    for (var mask = 0; mask < 8; mask++) {
      final candidate = List<bool>.from(baseModules);
      _applyMask(candidate, isFunction, size, mask);
      _drawFormatBits(candidate, size, mask);
      final penalty = _computePenalty(candidate, size);
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestModules = candidate;
      }
    }

    return QrMatrix(
      version: spec.version,
      size: size,
      modules: List<bool>.unmodifiable(bestModules),
    );
  }

  static Uint8List _buildDataCodewords(List<int> bytes, _QrVersionSpec spec) {
    final bits = <int>[];
    void appendBits(int value, int bitCount) {
      for (var i = bitCount - 1; i >= 0; i--) {
        bits.add((value >> i) & 1);
      }
    }

    // Mode indicator: Byte mode (0100)
    appendBits(0x4, 4);
    // Character count indicator (8 bits for Versions 1–9)
    appendBits(bytes.length, 8);
    for (final b in bytes) {
      appendBits(b, 8);
    }

    final capacityBits = spec.totalDataCodewords * 8;
    final terminatorLen =
        (capacityBits - bits.length).clamp(0, 4);
    appendBits(0, terminatorLen);

    while (bits.length % 8 != 0) {
      bits.add(0);
    }

    final out = Uint8List(spec.totalDataCodewords);
    var byteIdx = 0;
    for (var i = 0; i < bits.length; i += 8) {
      var val = 0;
      for (var b = 0; b < 8; b++) {
        val = (val << 1) | bits[i + b];
      }
      out[byteIdx++] = val;
    }

    const padBytes = [0xEC, 0x11];
    var padIdx = 0;
    while (byteIdx < spec.totalDataCodewords) {
      out[byteIdx++] = padBytes[padIdx % 2];
      padIdx++;
    }
    return out;
  }

  static Uint8List _interleaveWithEc(
    Uint8List dataCodewords,
    _QrVersionSpec spec,
  ) {
    final blocks = spec.blocks;
    final dataPerBlock = spec.dataPerBlock;
    final ecPerBlock = spec.ecPerBlock;

    final dataBlocks = <Uint8List>[];
    final ecBlocks = <Uint8List>[];
    final generator = _rsGenerator(ecPerBlock);

    for (var b = 0; b < blocks; b++) {
      final start = b * dataPerBlock;
      final blockData = Uint8List.sublistView(
        dataCodewords,
        start,
        start + dataPerBlock,
      );
      dataBlocks.add(blockData);
      ecBlocks.add(_rsRemainder(blockData, generator));
    }

    final result = BytesBuilder(copy: false);
    for (var i = 0; i < dataPerBlock; i++) {
      for (var b = 0; b < blocks; b++) {
        result.addByte(dataBlocks[b][i]);
      }
    }
    for (var i = 0; i < ecPerBlock; i++) {
      for (var b = 0; b < blocks; b++) {
        result.addByte(ecBlocks[b][i]);
      }
    }
    return result.toBytes();
  }

  static int _gfMultiply(int a, int b) {
    var result = 0;
    var x = a;
    var y = b;
    for (var i = 0; i < 8; i++) {
      if ((y & 1) != 0) {
        result ^= x;
      }
      final hiBitSet = (x & 0x80) != 0;
      x = (x << 1) & 0xFF;
      if (hiBitSet) {
        x ^= 0x1D;
      }
      y >>= 1;
    }
    return result;
  }

  static Uint8List _rsGenerator(int degree) {
    var poly = Uint8List.fromList([1]);
    var root = 1;
    for (var i = 0; i < degree; i++) {
      final next = Uint8List(poly.length + 1);
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= _gfMultiply(poly[j], root);
      }
      poly = next;
      root = _gfMultiply(root, 2);
    }
    return poly;
  }

  static Uint8List _rsRemainder(Uint8List data, Uint8List generator) {
    final degree = generator.length - 1;
    final rem = Uint8List(degree);
    for (final byte in data) {
      final factor = byte ^ rem[0];
      for (var i = 0; i < degree - 1; i++) {
        rem[i] = rem[i + 1];
      }
      rem[degree - 1] = 0;
      for (var i = 0; i < degree; i++) {
        rem[i] ^= _gfMultiply(generator[i + 1], factor);
      }
    }
    return rem;
  }

  static void _drawFunctionPatterns(
    List<bool> modules,
    List<bool> isFunction,
    _QrVersionSpec spec,
  ) {
    final size = spec.size;

    void setFunc(int r, int c, bool dark) {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      modules[r * size + c] = dark;
      isFunction[r * size + c] = true;
    }

    // Timing patterns
    for (var i = 0; i < size; i++) {
      setFunc(6, i, i % 2 == 0);
      setFunc(i, 6, i % 2 == 0);
    }

    // Finder patterns + separators (top-left, top-right, bottom-left)
    void drawFinder(int centerR, int centerC) {
      for (var dr = -4; dr <= 4; dr++) {
        for (var dc = -4; dc <= 4; dc++) {
          final dist = dr.abs() > dc.abs() ? dr.abs() : dc.abs();
          final dark = dist != 2 && dist != 4;
          setFunc(centerR + dr, centerC + dc, dark);
        }
      }
    }

    drawFinder(3, 3);
    drawFinder(3, size - 4);
    drawFinder(size - 4, 3);

    // Alignment patterns
    final centers = spec.alignmentCenters;
    for (var i = 0; i < centers.length; i++) {
      for (var j = 0; j < centers.length; j++) {
        final isFinderCorner = (i == 0 && j == 0) ||
            (i == 0 && j == centers.length - 1) ||
            (i == centers.length - 1 && j == 0);
        if (isFinderCorner) continue;
        final cr = centers[i];
        final cc = centers[j];
        for (var dr = -2; dr <= 2; dr++) {
          for (var dc = -2; dc <= 2; dc++) {
            final dist = dr.abs() > dc.abs() ? dr.abs() : dc.abs();
            setFunc(cr + dr, cc + dc, dist != 1);
          }
        }
      }
    }

    // Reserve format information strips + dark module
    for (var i = 0; i <= 8; i++) {
      if (i != 6) {
        setFunc(8, i, false);
        setFunc(i, 8, false);
      }
    }
    for (var i = 0; i < 8; i++) {
      setFunc(8, size - 1 - i, false);
    }
    for (var i = 0; i < 7; i++) {
      setFunc(size - 1 - i, 8, false);
    }
    setFunc(size - 8, 8, true);
  }

  static void _placeDataBits(
    List<bool> modules,
    List<bool> isFunction,
    int size,
    Uint8List codewords,
  ) {
    final totalBits = codewords.length * 8;
    var bitIndex = 0;
    var upward = true;

    for (var right = size - 1; right >= 1; right -= 2) {
      if (right == 6) right = 5;
      for (var step = 0; step < size; step++) {
        final row = upward ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          final col = right - dx;
          final idx = row * size + col;
          if (!isFunction[idx]) {
            var dark = false;
            if (bitIndex < totalBits) {
              dark =
                  ((codewords[bitIndex >> 3] >> (7 - (bitIndex & 7))) & 1) != 0;
              bitIndex++;
            }
            modules[idx] = dark;
          }
        }
      }
      upward = !upward;
    }
  }

  static void _applyMask(
    List<bool> modules,
    List<bool> isFunction,
    int size,
    int mask,
  ) {
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        final idx = r * size + c;
        if (isFunction[idx]) continue;
        final invert = switch (mask) {
          0 => (r + c) % 2 == 0,
          1 => r % 2 == 0,
          2 => c % 3 == 0,
          3 => (r + c) % 3 == 0,
          4 => ((r ~/ 2) + (c ~/ 3)) % 2 == 0,
          5 => (r * c) % 2 + (r * c) % 3 == 0,
          6 => ((r * c) % 2 + (r * c) % 3) % 2 == 0,
          7 => ((r + c) % 2 + (r * c) % 3) % 2 == 0,
          _ => false,
        };
        if (invert) {
          modules[idx] = !modules[idx];
        }
      }
    }
  }

  static void _drawFormatBits(List<bool> modules, int size, int mask) {
    // EC level M = 00
    final data = (0x00 << 3) | (mask & 0x7);
    var rem = data;
    for (var i = 0; i < 10; i++) {
      rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
    }
    final bits = ((data << 10) | rem) ^ 0x5412;

    bool bitAt(int i) => ((bits >> i) & 1) != 0;

    for (var i = 0; i <= 5; i++) {
      modules[i * size + 8] = bitAt(i);
    }
    modules[7 * size + 8] = bitAt(6);
    modules[8 * size + 8] = bitAt(7);
    modules[8 * size + 7] = bitAt(8);
    for (var i = 9; i < 15; i++) {
      modules[8 * size + (14 - i)] = bitAt(i);
    }

    for (var i = 0; i < 8; i++) {
      modules[8 * size + (size - 1 - i)] = bitAt(i);
    }
    for (var i = 8; i < 15; i++) {
      modules[(size - 15 + i) * size + 8] = bitAt(i);
    }
    modules[(size - 8) * size + 8] = true;
  }

  static int _computePenalty(List<bool> modules, int size) {
    var penalty = 0;

    // Rule 1: runs of 5+ same-color modules in rows & columns
    for (var r = 0; r < size; r++) {
      var runColor = modules[r * size];
      var runLen = 1;
      for (var c = 1; c < size; c++) {
        final cur = modules[r * size + c];
        if (cur == runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = cur;
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }

    for (var c = 0; c < size; c++) {
      var runColor = modules[c];
      var runLen = 1;
      for (var r = 1; r < size; r++) {
        final cur = modules[r * size + c];
        if (cur == runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = cur;
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }

    // Rule 2: 2x2 blocks of same color
    for (var r = 0; r < size - 1; r++) {
      for (var c = 0; c < size - 1; c++) {
        final color = modules[r * size + c];
        if (color == modules[r * size + c + 1] &&
            color == modules[(r + 1) * size + c] &&
            color == modules[(r + 1) * size + c + 1]) {
          penalty += 3;
        }
      }
    }

    return penalty;
  }
}

class QrCodeWidget extends StatelessWidget {
  const QrCodeWidget({
    super.key,
    required this.data,
    this.dimension = 200,
    this.foregroundColor = const Color(0xFF111827),
    this.backgroundColor = Colors.white,
  });

  final String data;
  final double dimension;
  final Color foregroundColor;
  final Color backgroundColor;

  @override
  Widget build(BuildContext context) {
    final matrix = QrMatrixEncoder.encode(data);
    return SizedBox(
      width: dimension,
      height: dimension,
      child: CustomPaint(
        painter: _QrPainter(
          matrix: matrix,
          foregroundColor: foregroundColor,
          backgroundColor: backgroundColor,
        ),
      ),
    );
  }
}

class _QrPainter extends CustomPainter {
  _QrPainter({
    required this.matrix,
    required this.foregroundColor,
    required this.backgroundColor,
  });

  final QrMatrix matrix;
  final Color foregroundColor;
  final Color backgroundColor;

  @override
  void paint(Canvas canvas, Size size) {
    final bgPaint = Paint()..color = backgroundColor;
    canvas.drawRect(Offset.zero & size, bgPaint);

    // 4-module quiet zone around the QR code per ISO/IEC 18004
    const quietModules = 4;
    final totalModules = matrix.size + quietModules * 2;
    final moduleSize = size.width / totalModules;
    final fgPaint = Paint()..color = foregroundColor;

    for (var r = 0; r < matrix.size; r++) {
      for (var c = 0; c < matrix.size; c++) {
        if (matrix.isDark(r, c)) {
          canvas.drawRect(
            Rect.fromLTWH(
              (c + quietModules) * moduleSize,
              (r + quietModules) * moduleSize,
              moduleSize + 0.25,
              moduleSize + 0.25,
            ),
            fgPaint,
          );
        }
      }
    }
  }

  @override
  bool shouldRepaint(covariant _QrPainter oldDelegate) =>
      oldDelegate.matrix != matrix;
}
