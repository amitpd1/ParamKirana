import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';

class ShopPhotoData {
  const ShopPhotoData({
    required this.bytes,
    required this.fileName,
  });

  final List<int> bytes;
  final String fileName;
}

class GpsPin {
  const GpsPin({
    required this.lat,
    required this.lng,
  });

  final double lat;
  final double lng;
}

/// Picks or captures a shop photo for Step 1 of onboarding.
abstract class ShopPhotoPicker {
  Future<ShopPhotoData?> pickShopPhoto();
}

class ImagePickerShopPhotoPicker implements ShopPhotoPicker {
  ImagePickerShopPhotoPicker({ImagePicker? picker})
      : _picker = picker ?? ImagePicker();

  final ImagePicker _picker;

  @override
  Future<ShopPhotoData?> pickShopPhoto() async {
    final picked = await _picker.pickImage(
      source: ImageSource.gallery,
      maxWidth: 1200,
      imageQuality: 82,
    );
    if (picked == null) {
      return null;
    }
    final bytes = await picked.readAsBytes();
    return ShopPhotoData(bytes: bytes, fileName: picked.name);
  }
}

/// Captures optional one-tap native GPS coordinates (no map tile SDK required).
abstract class LocationCaptureService {
  Future<GpsPin?> captureCurrentLocation();
}

class GeolocatorLocationCaptureService implements LocationCaptureService {
  @override
  Future<GpsPin?> captureCurrentLocation() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      return null;
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied ||
        permission == LocationPermission.deniedForever) {
      return null;
    }

    final position = await Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(
        accuracy: LocationAccuracy.high,
        timeLimit: Duration(seconds: 15),
      ),
    );
    return GpsPin(lat: position.latitude, lng: position.longitude);
  }
}
