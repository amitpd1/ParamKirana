// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'owner_database.dart';

// ignore_for_file: type=lint
class $LocalStoreProductsTable extends LocalStoreProducts
    with TableInfo<$LocalStoreProductsTable, LocalStoreProductRow> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $LocalStoreProductsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
      'id', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _storeIdMeta =
      const VerificationMeta('storeId');
  @override
  late final GeneratedColumn<String> storeId = GeneratedColumn<String>(
      'store_id', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _masterProductIdMeta =
      const VerificationMeta('masterProductId');
  @override
  late final GeneratedColumn<String> masterProductId = GeneratedColumn<String>(
      'master_product_id', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _categoryIdMeta =
      const VerificationMeta('categoryId');
  @override
  late final GeneratedColumn<String> categoryId = GeneratedColumn<String>(
      'category_id', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _categoryNameEnMeta =
      const VerificationMeta('categoryNameEn');
  @override
  late final GeneratedColumn<String> categoryNameEn = GeneratedColumn<String>(
      'category_name_en', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _categoryNameKnMeta =
      const VerificationMeta('categoryNameKn');
  @override
  late final GeneratedColumn<String> categoryNameKn = GeneratedColumn<String>(
      'category_name_kn', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _nameEnMeta = const VerificationMeta('nameEn');
  @override
  late final GeneratedColumn<String> nameEn = GeneratedColumn<String>(
      'name_en', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _nameKnMeta = const VerificationMeta('nameKn');
  @override
  late final GeneratedColumn<String> nameKn = GeneratedColumn<String>(
      'name_kn', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _brandMeta = const VerificationMeta('brand');
  @override
  late final GeneratedColumn<String> brand = GeneratedColumn<String>(
      'brand', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _packSizeLabelMeta =
      const VerificationMeta('packSizeLabel');
  @override
  late final GeneratedColumn<String> packSizeLabel = GeneratedColumn<String>(
      'pack_size_label', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _imageUrlMeta =
      const VerificationMeta('imageUrl');
  @override
  late final GeneratedColumn<String> imageUrl = GeneratedColumn<String>(
      'image_url', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _pricePaiseMeta =
      const VerificationMeta('pricePaise');
  @override
  late final GeneratedColumn<int> pricePaise = GeneratedColumn<int>(
      'price_paise', aliasedName, false,
      type: DriftSqlType.int, requiredDuringInsert: true);
  static const VerificationMeta _mrpPaiseMeta =
      const VerificationMeta('mrpPaise');
  @override
  late final GeneratedColumn<int> mrpPaise = GeneratedColumn<int>(
      'mrp_paise', aliasedName, false,
      type: DriftSqlType.int, requiredDuringInsert: true);
  static const VerificationMeta _unitTypeMeta =
      const VerificationMeta('unitType');
  @override
  late final GeneratedColumn<String> unitType = GeneratedColumn<String>(
      'unit_type', aliasedName, false,
      type: DriftSqlType.string,
      requiredDuringInsert: false,
      defaultValue: const Constant('PACKED'));
  static const VerificationMeta _weightStepsJsonMeta =
      const VerificationMeta('weightStepsJson');
  @override
  late final GeneratedColumn<String> weightStepsJson = GeneratedColumn<String>(
      'weight_steps_json', aliasedName, false,
      type: DriftSqlType.string,
      requiredDuringInsert: false,
      defaultValue: const Constant('[]'));
  static const VerificationMeta _inStockMeta =
      const VerificationMeta('inStock');
  @override
  late final GeneratedColumn<bool> inStock = GeneratedColumn<bool>(
      'in_stock', aliasedName, false,
      type: DriftSqlType.bool,
      requiredDuringInsert: false,
      defaultConstraints:
          GeneratedColumn.constraintIsAlways('CHECK ("in_stock" IN (0, 1))'),
      defaultValue: const Constant(true));
  static const VerificationMeta _isFeaturedMeta =
      const VerificationMeta('isFeatured');
  @override
  late final GeneratedColumn<bool> isFeatured = GeneratedColumn<bool>(
      'is_featured', aliasedName, false,
      type: DriftSqlType.bool,
      requiredDuringInsert: false,
      defaultConstraints:
          GeneratedColumn.constraintIsAlways('CHECK ("is_featured" IN (0, 1))'),
      defaultValue: const Constant(false));
  static const VerificationMeta _reviewStatusMeta =
      const VerificationMeta('reviewStatus');
  @override
  late final GeneratedColumn<String> reviewStatus = GeneratedColumn<String>(
      'review_status', aliasedName, false,
      type: DriftSqlType.string,
      requiredDuringInsert: false,
      defaultValue: const Constant('APPROVED'));
  static const VerificationMeta _updatedAtMeta =
      const VerificationMeta('updatedAt');
  @override
  late final GeneratedColumn<DateTime> updatedAt = GeneratedColumn<DateTime>(
      'updated_at', aliasedName, false,
      type: DriftSqlType.dateTime, requiredDuringInsert: true);
  static const VerificationMeta _hasPendingMutationMeta =
      const VerificationMeta('hasPendingMutation');
  @override
  late final GeneratedColumn<bool> hasPendingMutation = GeneratedColumn<bool>(
      'has_pending_mutation', aliasedName, false,
      type: DriftSqlType.bool,
      requiredDuringInsert: false,
      defaultConstraints: GeneratedColumn.constraintIsAlways(
          'CHECK ("has_pending_mutation" IN (0, 1))'),
      defaultValue: const Constant(false));
  @override
  List<GeneratedColumn> get $columns => [
        id,
        storeId,
        masterProductId,
        categoryId,
        categoryNameEn,
        categoryNameKn,
        nameEn,
        nameKn,
        brand,
        packSizeLabel,
        imageUrl,
        pricePaise,
        mrpPaise,
        unitType,
        weightStepsJson,
        inStock,
        isFeatured,
        reviewStatus,
        updatedAt,
        hasPendingMutation
      ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'local_store_products';
  @override
  VerificationContext validateIntegrity(
      Insertable<LocalStoreProductRow> instance,
      {bool isInserting = false}) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('store_id')) {
      context.handle(_storeIdMeta,
          storeId.isAcceptableOrUnknown(data['store_id']!, _storeIdMeta));
    } else if (isInserting) {
      context.missing(_storeIdMeta);
    }
    if (data.containsKey('master_product_id')) {
      context.handle(
          _masterProductIdMeta,
          masterProductId.isAcceptableOrUnknown(
              data['master_product_id']!, _masterProductIdMeta));
    }
    if (data.containsKey('category_id')) {
      context.handle(
          _categoryIdMeta,
          categoryId.isAcceptableOrUnknown(
              data['category_id']!, _categoryIdMeta));
    } else if (isInserting) {
      context.missing(_categoryIdMeta);
    }
    if (data.containsKey('category_name_en')) {
      context.handle(
          _categoryNameEnMeta,
          categoryNameEn.isAcceptableOrUnknown(
              data['category_name_en']!, _categoryNameEnMeta));
    }
    if (data.containsKey('category_name_kn')) {
      context.handle(
          _categoryNameKnMeta,
          categoryNameKn.isAcceptableOrUnknown(
              data['category_name_kn']!, _categoryNameKnMeta));
    }
    if (data.containsKey('name_en')) {
      context.handle(_nameEnMeta,
          nameEn.isAcceptableOrUnknown(data['name_en']!, _nameEnMeta));
    } else if (isInserting) {
      context.missing(_nameEnMeta);
    }
    if (data.containsKey('name_kn')) {
      context.handle(_nameKnMeta,
          nameKn.isAcceptableOrUnknown(data['name_kn']!, _nameKnMeta));
    }
    if (data.containsKey('brand')) {
      context.handle(
          _brandMeta, brand.isAcceptableOrUnknown(data['brand']!, _brandMeta));
    }
    if (data.containsKey('pack_size_label')) {
      context.handle(
          _packSizeLabelMeta,
          packSizeLabel.isAcceptableOrUnknown(
              data['pack_size_label']!, _packSizeLabelMeta));
    }
    if (data.containsKey('image_url')) {
      context.handle(_imageUrlMeta,
          imageUrl.isAcceptableOrUnknown(data['image_url']!, _imageUrlMeta));
    }
    if (data.containsKey('price_paise')) {
      context.handle(
          _pricePaiseMeta,
          pricePaise.isAcceptableOrUnknown(
              data['price_paise']!, _pricePaiseMeta));
    } else if (isInserting) {
      context.missing(_pricePaiseMeta);
    }
    if (data.containsKey('mrp_paise')) {
      context.handle(_mrpPaiseMeta,
          mrpPaise.isAcceptableOrUnknown(data['mrp_paise']!, _mrpPaiseMeta));
    } else if (isInserting) {
      context.missing(_mrpPaiseMeta);
    }
    if (data.containsKey('unit_type')) {
      context.handle(_unitTypeMeta,
          unitType.isAcceptableOrUnknown(data['unit_type']!, _unitTypeMeta));
    }
    if (data.containsKey('weight_steps_json')) {
      context.handle(
          _weightStepsJsonMeta,
          weightStepsJson.isAcceptableOrUnknown(
              data['weight_steps_json']!, _weightStepsJsonMeta));
    }
    if (data.containsKey('in_stock')) {
      context.handle(_inStockMeta,
          inStock.isAcceptableOrUnknown(data['in_stock']!, _inStockMeta));
    }
    if (data.containsKey('is_featured')) {
      context.handle(
          _isFeaturedMeta,
          isFeatured.isAcceptableOrUnknown(
              data['is_featured']!, _isFeaturedMeta));
    }
    if (data.containsKey('review_status')) {
      context.handle(
          _reviewStatusMeta,
          reviewStatus.isAcceptableOrUnknown(
              data['review_status']!, _reviewStatusMeta));
    }
    if (data.containsKey('updated_at')) {
      context.handle(_updatedAtMeta,
          updatedAt.isAcceptableOrUnknown(data['updated_at']!, _updatedAtMeta));
    } else if (isInserting) {
      context.missing(_updatedAtMeta);
    }
    if (data.containsKey('has_pending_mutation')) {
      context.handle(
          _hasPendingMutationMeta,
          hasPendingMutation.isAcceptableOrUnknown(
              data['has_pending_mutation']!, _hasPendingMutationMeta));
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  LocalStoreProductRow map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return LocalStoreProductRow(
      id: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}id'])!,
      storeId: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}store_id'])!,
      masterProductId: attachedDatabase.typeMapping.read(
          DriftSqlType.string, data['${effectivePrefix}master_product_id']),
      categoryId: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}category_id'])!,
      categoryNameEn: attachedDatabase.typeMapping.read(
          DriftSqlType.string, data['${effectivePrefix}category_name_en']),
      categoryNameKn: attachedDatabase.typeMapping.read(
          DriftSqlType.string, data['${effectivePrefix}category_name_kn']),
      nameEn: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}name_en'])!,
      nameKn: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}name_kn']),
      brand: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}brand']),
      packSizeLabel: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}pack_size_label']),
      imageUrl: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}image_url']),
      pricePaise: attachedDatabase.typeMapping
          .read(DriftSqlType.int, data['${effectivePrefix}price_paise'])!,
      mrpPaise: attachedDatabase.typeMapping
          .read(DriftSqlType.int, data['${effectivePrefix}mrp_paise'])!,
      unitType: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}unit_type'])!,
      weightStepsJson: attachedDatabase.typeMapping.read(
          DriftSqlType.string, data['${effectivePrefix}weight_steps_json'])!,
      inStock: attachedDatabase.typeMapping
          .read(DriftSqlType.bool, data['${effectivePrefix}in_stock'])!,
      isFeatured: attachedDatabase.typeMapping
          .read(DriftSqlType.bool, data['${effectivePrefix}is_featured'])!,
      reviewStatus: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}review_status'])!,
      updatedAt: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}updated_at'])!,
      hasPendingMutation: attachedDatabase.typeMapping.read(
          DriftSqlType.bool, data['${effectivePrefix}has_pending_mutation'])!,
    );
  }

  @override
  $LocalStoreProductsTable createAlias(String alias) {
    return $LocalStoreProductsTable(attachedDatabase, alias);
  }
}

class LocalStoreProductRow extends DataClass
    implements Insertable<LocalStoreProductRow> {
  final String id;
  final String storeId;
  final String? masterProductId;
  final String categoryId;
  final String? categoryNameEn;
  final String? categoryNameKn;
  final String nameEn;
  final String? nameKn;
  final String? brand;
  final String? packSizeLabel;
  final String? imageUrl;
  final int pricePaise;
  final int mrpPaise;
  final String unitType;
  final String weightStepsJson;
  final bool inStock;
  final bool isFeatured;
  final String reviewStatus;
  final DateTime updatedAt;
  final bool hasPendingMutation;
  const LocalStoreProductRow(
      {required this.id,
      required this.storeId,
      this.masterProductId,
      required this.categoryId,
      this.categoryNameEn,
      this.categoryNameKn,
      required this.nameEn,
      this.nameKn,
      this.brand,
      this.packSizeLabel,
      this.imageUrl,
      required this.pricePaise,
      required this.mrpPaise,
      required this.unitType,
      required this.weightStepsJson,
      required this.inStock,
      required this.isFeatured,
      required this.reviewStatus,
      required this.updatedAt,
      required this.hasPendingMutation});
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['store_id'] = Variable<String>(storeId);
    if (!nullToAbsent || masterProductId != null) {
      map['master_product_id'] = Variable<String>(masterProductId);
    }
    map['category_id'] = Variable<String>(categoryId);
    if (!nullToAbsent || categoryNameEn != null) {
      map['category_name_en'] = Variable<String>(categoryNameEn);
    }
    if (!nullToAbsent || categoryNameKn != null) {
      map['category_name_kn'] = Variable<String>(categoryNameKn);
    }
    map['name_en'] = Variable<String>(nameEn);
    if (!nullToAbsent || nameKn != null) {
      map['name_kn'] = Variable<String>(nameKn);
    }
    if (!nullToAbsent || brand != null) {
      map['brand'] = Variable<String>(brand);
    }
    if (!nullToAbsent || packSizeLabel != null) {
      map['pack_size_label'] = Variable<String>(packSizeLabel);
    }
    if (!nullToAbsent || imageUrl != null) {
      map['image_url'] = Variable<String>(imageUrl);
    }
    map['price_paise'] = Variable<int>(pricePaise);
    map['mrp_paise'] = Variable<int>(mrpPaise);
    map['unit_type'] = Variable<String>(unitType);
    map['weight_steps_json'] = Variable<String>(weightStepsJson);
    map['in_stock'] = Variable<bool>(inStock);
    map['is_featured'] = Variable<bool>(isFeatured);
    map['review_status'] = Variable<String>(reviewStatus);
    map['updated_at'] = Variable<DateTime>(updatedAt);
    map['has_pending_mutation'] = Variable<bool>(hasPendingMutation);
    return map;
  }

  LocalStoreProductsCompanion toCompanion(bool nullToAbsent) {
    return LocalStoreProductsCompanion(
      id: Value(id),
      storeId: Value(storeId),
      masterProductId: masterProductId == null && nullToAbsent
          ? const Value.absent()
          : Value(masterProductId),
      categoryId: Value(categoryId),
      categoryNameEn: categoryNameEn == null && nullToAbsent
          ? const Value.absent()
          : Value(categoryNameEn),
      categoryNameKn: categoryNameKn == null && nullToAbsent
          ? const Value.absent()
          : Value(categoryNameKn),
      nameEn: Value(nameEn),
      nameKn:
          nameKn == null && nullToAbsent ? const Value.absent() : Value(nameKn),
      brand:
          brand == null && nullToAbsent ? const Value.absent() : Value(brand),
      packSizeLabel: packSizeLabel == null && nullToAbsent
          ? const Value.absent()
          : Value(packSizeLabel),
      imageUrl: imageUrl == null && nullToAbsent
          ? const Value.absent()
          : Value(imageUrl),
      pricePaise: Value(pricePaise),
      mrpPaise: Value(mrpPaise),
      unitType: Value(unitType),
      weightStepsJson: Value(weightStepsJson),
      inStock: Value(inStock),
      isFeatured: Value(isFeatured),
      reviewStatus: Value(reviewStatus),
      updatedAt: Value(updatedAt),
      hasPendingMutation: Value(hasPendingMutation),
    );
  }

  factory LocalStoreProductRow.fromJson(Map<String, dynamic> json,
      {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return LocalStoreProductRow(
      id: serializer.fromJson<String>(json['id']),
      storeId: serializer.fromJson<String>(json['storeId']),
      masterProductId: serializer.fromJson<String?>(json['masterProductId']),
      categoryId: serializer.fromJson<String>(json['categoryId']),
      categoryNameEn: serializer.fromJson<String?>(json['categoryNameEn']),
      categoryNameKn: serializer.fromJson<String?>(json['categoryNameKn']),
      nameEn: serializer.fromJson<String>(json['nameEn']),
      nameKn: serializer.fromJson<String?>(json['nameKn']),
      brand: serializer.fromJson<String?>(json['brand']),
      packSizeLabel: serializer.fromJson<String?>(json['packSizeLabel']),
      imageUrl: serializer.fromJson<String?>(json['imageUrl']),
      pricePaise: serializer.fromJson<int>(json['pricePaise']),
      mrpPaise: serializer.fromJson<int>(json['mrpPaise']),
      unitType: serializer.fromJson<String>(json['unitType']),
      weightStepsJson: serializer.fromJson<String>(json['weightStepsJson']),
      inStock: serializer.fromJson<bool>(json['inStock']),
      isFeatured: serializer.fromJson<bool>(json['isFeatured']),
      reviewStatus: serializer.fromJson<String>(json['reviewStatus']),
      updatedAt: serializer.fromJson<DateTime>(json['updatedAt']),
      hasPendingMutation: serializer.fromJson<bool>(json['hasPendingMutation']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'storeId': serializer.toJson<String>(storeId),
      'masterProductId': serializer.toJson<String?>(masterProductId),
      'categoryId': serializer.toJson<String>(categoryId),
      'categoryNameEn': serializer.toJson<String?>(categoryNameEn),
      'categoryNameKn': serializer.toJson<String?>(categoryNameKn),
      'nameEn': serializer.toJson<String>(nameEn),
      'nameKn': serializer.toJson<String?>(nameKn),
      'brand': serializer.toJson<String?>(brand),
      'packSizeLabel': serializer.toJson<String?>(packSizeLabel),
      'imageUrl': serializer.toJson<String?>(imageUrl),
      'pricePaise': serializer.toJson<int>(pricePaise),
      'mrpPaise': serializer.toJson<int>(mrpPaise),
      'unitType': serializer.toJson<String>(unitType),
      'weightStepsJson': serializer.toJson<String>(weightStepsJson),
      'inStock': serializer.toJson<bool>(inStock),
      'isFeatured': serializer.toJson<bool>(isFeatured),
      'reviewStatus': serializer.toJson<String>(reviewStatus),
      'updatedAt': serializer.toJson<DateTime>(updatedAt),
      'hasPendingMutation': serializer.toJson<bool>(hasPendingMutation),
    };
  }

  LocalStoreProductRow copyWith(
          {String? id,
          String? storeId,
          Value<String?> masterProductId = const Value.absent(),
          String? categoryId,
          Value<String?> categoryNameEn = const Value.absent(),
          Value<String?> categoryNameKn = const Value.absent(),
          String? nameEn,
          Value<String?> nameKn = const Value.absent(),
          Value<String?> brand = const Value.absent(),
          Value<String?> packSizeLabel = const Value.absent(),
          Value<String?> imageUrl = const Value.absent(),
          int? pricePaise,
          int? mrpPaise,
          String? unitType,
          String? weightStepsJson,
          bool? inStock,
          bool? isFeatured,
          String? reviewStatus,
          DateTime? updatedAt,
          bool? hasPendingMutation}) =>
      LocalStoreProductRow(
        id: id ?? this.id,
        storeId: storeId ?? this.storeId,
        masterProductId: masterProductId.present
            ? masterProductId.value
            : this.masterProductId,
        categoryId: categoryId ?? this.categoryId,
        categoryNameEn:
            categoryNameEn.present ? categoryNameEn.value : this.categoryNameEn,
        categoryNameKn:
            categoryNameKn.present ? categoryNameKn.value : this.categoryNameKn,
        nameEn: nameEn ?? this.nameEn,
        nameKn: nameKn.present ? nameKn.value : this.nameKn,
        brand: brand.present ? brand.value : this.brand,
        packSizeLabel:
            packSizeLabel.present ? packSizeLabel.value : this.packSizeLabel,
        imageUrl: imageUrl.present ? imageUrl.value : this.imageUrl,
        pricePaise: pricePaise ?? this.pricePaise,
        mrpPaise: mrpPaise ?? this.mrpPaise,
        unitType: unitType ?? this.unitType,
        weightStepsJson: weightStepsJson ?? this.weightStepsJson,
        inStock: inStock ?? this.inStock,
        isFeatured: isFeatured ?? this.isFeatured,
        reviewStatus: reviewStatus ?? this.reviewStatus,
        updatedAt: updatedAt ?? this.updatedAt,
        hasPendingMutation: hasPendingMutation ?? this.hasPendingMutation,
      );
  LocalStoreProductRow copyWithCompanion(LocalStoreProductsCompanion data) {
    return LocalStoreProductRow(
      id: data.id.present ? data.id.value : this.id,
      storeId: data.storeId.present ? data.storeId.value : this.storeId,
      masterProductId: data.masterProductId.present
          ? data.masterProductId.value
          : this.masterProductId,
      categoryId:
          data.categoryId.present ? data.categoryId.value : this.categoryId,
      categoryNameEn: data.categoryNameEn.present
          ? data.categoryNameEn.value
          : this.categoryNameEn,
      categoryNameKn: data.categoryNameKn.present
          ? data.categoryNameKn.value
          : this.categoryNameKn,
      nameEn: data.nameEn.present ? data.nameEn.value : this.nameEn,
      nameKn: data.nameKn.present ? data.nameKn.value : this.nameKn,
      brand: data.brand.present ? data.brand.value : this.brand,
      packSizeLabel: data.packSizeLabel.present
          ? data.packSizeLabel.value
          : this.packSizeLabel,
      imageUrl: data.imageUrl.present ? data.imageUrl.value : this.imageUrl,
      pricePaise:
          data.pricePaise.present ? data.pricePaise.value : this.pricePaise,
      mrpPaise: data.mrpPaise.present ? data.mrpPaise.value : this.mrpPaise,
      unitType: data.unitType.present ? data.unitType.value : this.unitType,
      weightStepsJson: data.weightStepsJson.present
          ? data.weightStepsJson.value
          : this.weightStepsJson,
      inStock: data.inStock.present ? data.inStock.value : this.inStock,
      isFeatured:
          data.isFeatured.present ? data.isFeatured.value : this.isFeatured,
      reviewStatus: data.reviewStatus.present
          ? data.reviewStatus.value
          : this.reviewStatus,
      updatedAt: data.updatedAt.present ? data.updatedAt.value : this.updatedAt,
      hasPendingMutation: data.hasPendingMutation.present
          ? data.hasPendingMutation.value
          : this.hasPendingMutation,
    );
  }

  @override
  String toString() {
    return (StringBuffer('LocalStoreProductRow(')
          ..write('id: $id, ')
          ..write('storeId: $storeId, ')
          ..write('masterProductId: $masterProductId, ')
          ..write('categoryId: $categoryId, ')
          ..write('categoryNameEn: $categoryNameEn, ')
          ..write('categoryNameKn: $categoryNameKn, ')
          ..write('nameEn: $nameEn, ')
          ..write('nameKn: $nameKn, ')
          ..write('brand: $brand, ')
          ..write('packSizeLabel: $packSizeLabel, ')
          ..write('imageUrl: $imageUrl, ')
          ..write('pricePaise: $pricePaise, ')
          ..write('mrpPaise: $mrpPaise, ')
          ..write('unitType: $unitType, ')
          ..write('weightStepsJson: $weightStepsJson, ')
          ..write('inStock: $inStock, ')
          ..write('isFeatured: $isFeatured, ')
          ..write('reviewStatus: $reviewStatus, ')
          ..write('updatedAt: $updatedAt, ')
          ..write('hasPendingMutation: $hasPendingMutation')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
      id,
      storeId,
      masterProductId,
      categoryId,
      categoryNameEn,
      categoryNameKn,
      nameEn,
      nameKn,
      brand,
      packSizeLabel,
      imageUrl,
      pricePaise,
      mrpPaise,
      unitType,
      weightStepsJson,
      inStock,
      isFeatured,
      reviewStatus,
      updatedAt,
      hasPendingMutation);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is LocalStoreProductRow &&
          other.id == this.id &&
          other.storeId == this.storeId &&
          other.masterProductId == this.masterProductId &&
          other.categoryId == this.categoryId &&
          other.categoryNameEn == this.categoryNameEn &&
          other.categoryNameKn == this.categoryNameKn &&
          other.nameEn == this.nameEn &&
          other.nameKn == this.nameKn &&
          other.brand == this.brand &&
          other.packSizeLabel == this.packSizeLabel &&
          other.imageUrl == this.imageUrl &&
          other.pricePaise == this.pricePaise &&
          other.mrpPaise == this.mrpPaise &&
          other.unitType == this.unitType &&
          other.weightStepsJson == this.weightStepsJson &&
          other.inStock == this.inStock &&
          other.isFeatured == this.isFeatured &&
          other.reviewStatus == this.reviewStatus &&
          other.updatedAt == this.updatedAt &&
          other.hasPendingMutation == this.hasPendingMutation);
}

class LocalStoreProductsCompanion
    extends UpdateCompanion<LocalStoreProductRow> {
  final Value<String> id;
  final Value<String> storeId;
  final Value<String?> masterProductId;
  final Value<String> categoryId;
  final Value<String?> categoryNameEn;
  final Value<String?> categoryNameKn;
  final Value<String> nameEn;
  final Value<String?> nameKn;
  final Value<String?> brand;
  final Value<String?> packSizeLabel;
  final Value<String?> imageUrl;
  final Value<int> pricePaise;
  final Value<int> mrpPaise;
  final Value<String> unitType;
  final Value<String> weightStepsJson;
  final Value<bool> inStock;
  final Value<bool> isFeatured;
  final Value<String> reviewStatus;
  final Value<DateTime> updatedAt;
  final Value<bool> hasPendingMutation;
  final Value<int> rowid;
  const LocalStoreProductsCompanion({
    this.id = const Value.absent(),
    this.storeId = const Value.absent(),
    this.masterProductId = const Value.absent(),
    this.categoryId = const Value.absent(),
    this.categoryNameEn = const Value.absent(),
    this.categoryNameKn = const Value.absent(),
    this.nameEn = const Value.absent(),
    this.nameKn = const Value.absent(),
    this.brand = const Value.absent(),
    this.packSizeLabel = const Value.absent(),
    this.imageUrl = const Value.absent(),
    this.pricePaise = const Value.absent(),
    this.mrpPaise = const Value.absent(),
    this.unitType = const Value.absent(),
    this.weightStepsJson = const Value.absent(),
    this.inStock = const Value.absent(),
    this.isFeatured = const Value.absent(),
    this.reviewStatus = const Value.absent(),
    this.updatedAt = const Value.absent(),
    this.hasPendingMutation = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  LocalStoreProductsCompanion.insert({
    required String id,
    required String storeId,
    this.masterProductId = const Value.absent(),
    required String categoryId,
    this.categoryNameEn = const Value.absent(),
    this.categoryNameKn = const Value.absent(),
    required String nameEn,
    this.nameKn = const Value.absent(),
    this.brand = const Value.absent(),
    this.packSizeLabel = const Value.absent(),
    this.imageUrl = const Value.absent(),
    required int pricePaise,
    required int mrpPaise,
    this.unitType = const Value.absent(),
    this.weightStepsJson = const Value.absent(),
    this.inStock = const Value.absent(),
    this.isFeatured = const Value.absent(),
    this.reviewStatus = const Value.absent(),
    required DateTime updatedAt,
    this.hasPendingMutation = const Value.absent(),
    this.rowid = const Value.absent(),
  })  : id = Value(id),
        storeId = Value(storeId),
        categoryId = Value(categoryId),
        nameEn = Value(nameEn),
        pricePaise = Value(pricePaise),
        mrpPaise = Value(mrpPaise),
        updatedAt = Value(updatedAt);
  static Insertable<LocalStoreProductRow> custom({
    Expression<String>? id,
    Expression<String>? storeId,
    Expression<String>? masterProductId,
    Expression<String>? categoryId,
    Expression<String>? categoryNameEn,
    Expression<String>? categoryNameKn,
    Expression<String>? nameEn,
    Expression<String>? nameKn,
    Expression<String>? brand,
    Expression<String>? packSizeLabel,
    Expression<String>? imageUrl,
    Expression<int>? pricePaise,
    Expression<int>? mrpPaise,
    Expression<String>? unitType,
    Expression<String>? weightStepsJson,
    Expression<bool>? inStock,
    Expression<bool>? isFeatured,
    Expression<String>? reviewStatus,
    Expression<DateTime>? updatedAt,
    Expression<bool>? hasPendingMutation,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (storeId != null) 'store_id': storeId,
      if (masterProductId != null) 'master_product_id': masterProductId,
      if (categoryId != null) 'category_id': categoryId,
      if (categoryNameEn != null) 'category_name_en': categoryNameEn,
      if (categoryNameKn != null) 'category_name_kn': categoryNameKn,
      if (nameEn != null) 'name_en': nameEn,
      if (nameKn != null) 'name_kn': nameKn,
      if (brand != null) 'brand': brand,
      if (packSizeLabel != null) 'pack_size_label': packSizeLabel,
      if (imageUrl != null) 'image_url': imageUrl,
      if (pricePaise != null) 'price_paise': pricePaise,
      if (mrpPaise != null) 'mrp_paise': mrpPaise,
      if (unitType != null) 'unit_type': unitType,
      if (weightStepsJson != null) 'weight_steps_json': weightStepsJson,
      if (inStock != null) 'in_stock': inStock,
      if (isFeatured != null) 'is_featured': isFeatured,
      if (reviewStatus != null) 'review_status': reviewStatus,
      if (updatedAt != null) 'updated_at': updatedAt,
      if (hasPendingMutation != null)
        'has_pending_mutation': hasPendingMutation,
      if (rowid != null) 'rowid': rowid,
    });
  }

  LocalStoreProductsCompanion copyWith(
      {Value<String>? id,
      Value<String>? storeId,
      Value<String?>? masterProductId,
      Value<String>? categoryId,
      Value<String?>? categoryNameEn,
      Value<String?>? categoryNameKn,
      Value<String>? nameEn,
      Value<String?>? nameKn,
      Value<String?>? brand,
      Value<String?>? packSizeLabel,
      Value<String?>? imageUrl,
      Value<int>? pricePaise,
      Value<int>? mrpPaise,
      Value<String>? unitType,
      Value<String>? weightStepsJson,
      Value<bool>? inStock,
      Value<bool>? isFeatured,
      Value<String>? reviewStatus,
      Value<DateTime>? updatedAt,
      Value<bool>? hasPendingMutation,
      Value<int>? rowid}) {
    return LocalStoreProductsCompanion(
      id: id ?? this.id,
      storeId: storeId ?? this.storeId,
      masterProductId: masterProductId ?? this.masterProductId,
      categoryId: categoryId ?? this.categoryId,
      categoryNameEn: categoryNameEn ?? this.categoryNameEn,
      categoryNameKn: categoryNameKn ?? this.categoryNameKn,
      nameEn: nameEn ?? this.nameEn,
      nameKn: nameKn ?? this.nameKn,
      brand: brand ?? this.brand,
      packSizeLabel: packSizeLabel ?? this.packSizeLabel,
      imageUrl: imageUrl ?? this.imageUrl,
      pricePaise: pricePaise ?? this.pricePaise,
      mrpPaise: mrpPaise ?? this.mrpPaise,
      unitType: unitType ?? this.unitType,
      weightStepsJson: weightStepsJson ?? this.weightStepsJson,
      inStock: inStock ?? this.inStock,
      isFeatured: isFeatured ?? this.isFeatured,
      reviewStatus: reviewStatus ?? this.reviewStatus,
      updatedAt: updatedAt ?? this.updatedAt,
      hasPendingMutation: hasPendingMutation ?? this.hasPendingMutation,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (storeId.present) {
      map['store_id'] = Variable<String>(storeId.value);
    }
    if (masterProductId.present) {
      map['master_product_id'] = Variable<String>(masterProductId.value);
    }
    if (categoryId.present) {
      map['category_id'] = Variable<String>(categoryId.value);
    }
    if (categoryNameEn.present) {
      map['category_name_en'] = Variable<String>(categoryNameEn.value);
    }
    if (categoryNameKn.present) {
      map['category_name_kn'] = Variable<String>(categoryNameKn.value);
    }
    if (nameEn.present) {
      map['name_en'] = Variable<String>(nameEn.value);
    }
    if (nameKn.present) {
      map['name_kn'] = Variable<String>(nameKn.value);
    }
    if (brand.present) {
      map['brand'] = Variable<String>(brand.value);
    }
    if (packSizeLabel.present) {
      map['pack_size_label'] = Variable<String>(packSizeLabel.value);
    }
    if (imageUrl.present) {
      map['image_url'] = Variable<String>(imageUrl.value);
    }
    if (pricePaise.present) {
      map['price_paise'] = Variable<int>(pricePaise.value);
    }
    if (mrpPaise.present) {
      map['mrp_paise'] = Variable<int>(mrpPaise.value);
    }
    if (unitType.present) {
      map['unit_type'] = Variable<String>(unitType.value);
    }
    if (weightStepsJson.present) {
      map['weight_steps_json'] = Variable<String>(weightStepsJson.value);
    }
    if (inStock.present) {
      map['in_stock'] = Variable<bool>(inStock.value);
    }
    if (isFeatured.present) {
      map['is_featured'] = Variable<bool>(isFeatured.value);
    }
    if (reviewStatus.present) {
      map['review_status'] = Variable<String>(reviewStatus.value);
    }
    if (updatedAt.present) {
      map['updated_at'] = Variable<DateTime>(updatedAt.value);
    }
    if (hasPendingMutation.present) {
      map['has_pending_mutation'] = Variable<bool>(hasPendingMutation.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('LocalStoreProductsCompanion(')
          ..write('id: $id, ')
          ..write('storeId: $storeId, ')
          ..write('masterProductId: $masterProductId, ')
          ..write('categoryId: $categoryId, ')
          ..write('categoryNameEn: $categoryNameEn, ')
          ..write('categoryNameKn: $categoryNameKn, ')
          ..write('nameEn: $nameEn, ')
          ..write('nameKn: $nameKn, ')
          ..write('brand: $brand, ')
          ..write('packSizeLabel: $packSizeLabel, ')
          ..write('imageUrl: $imageUrl, ')
          ..write('pricePaise: $pricePaise, ')
          ..write('mrpPaise: $mrpPaise, ')
          ..write('unitType: $unitType, ')
          ..write('weightStepsJson: $weightStepsJson, ')
          ..write('inStock: $inStock, ')
          ..write('isFeatured: $isFeatured, ')
          ..write('reviewStatus: $reviewStatus, ')
          ..write('updatedAt: $updatedAt, ')
          ..write('hasPendingMutation: $hasPendingMutation, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $LocalOrdersTodayTable extends LocalOrdersToday
    with TableInfo<$LocalOrdersTodayTable, LocalOrderTodayRow> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $LocalOrdersTodayTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
      'id', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _storeIdMeta =
      const VerificationMeta('storeId');
  @override
  late final GeneratedColumn<String> storeId = GeneratedColumn<String>(
      'store_id', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _orderNumberMeta =
      const VerificationMeta('orderNumber');
  @override
  late final GeneratedColumn<String> orderNumber = GeneratedColumn<String>(
      'order_number', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _statusMeta = const VerificationMeta('status');
  @override
  late final GeneratedColumn<String> status = GeneratedColumn<String>(
      'status', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _fulfillmentTypeMeta =
      const VerificationMeta('fulfillmentType');
  @override
  late final GeneratedColumn<String> fulfillmentType = GeneratedColumn<String>(
      'fulfillment_type', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _paymentMethodMeta =
      const VerificationMeta('paymentMethod');
  @override
  late final GeneratedColumn<String> paymentMethod = GeneratedColumn<String>(
      'payment_method', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _paymentStatusMeta =
      const VerificationMeta('paymentStatus');
  @override
  late final GeneratedColumn<String> paymentStatus = GeneratedColumn<String>(
      'payment_status', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _subtotalPaiseMeta =
      const VerificationMeta('subtotalPaise');
  @override
  late final GeneratedColumn<int> subtotalPaise = GeneratedColumn<int>(
      'subtotal_paise', aliasedName, false,
      type: DriftSqlType.int, requiredDuringInsert: true);
  static const VerificationMeta _deliveryFeePaiseMeta =
      const VerificationMeta('deliveryFeePaise');
  @override
  late final GeneratedColumn<int> deliveryFeePaise = GeneratedColumn<int>(
      'delivery_fee_paise', aliasedName, false,
      type: DriftSqlType.int, requiredDuringInsert: true);
  static const VerificationMeta _totalPaiseMeta =
      const VerificationMeta('totalPaise');
  @override
  late final GeneratedColumn<int> totalPaise = GeneratedColumn<int>(
      'total_paise', aliasedName, false,
      type: DriftSqlType.int, requiredDuringInsert: true);
  static const VerificationMeta _itemCountMeta =
      const VerificationMeta('itemCount');
  @override
  late final GeneratedColumn<int> itemCount = GeneratedColumn<int>(
      'item_count', aliasedName, false,
      type: DriftSqlType.int, requiredDuringInsert: true);
  static const VerificationMeta _customerNameMeta =
      const VerificationMeta('customerName');
  @override
  late final GeneratedColumn<String> customerName = GeneratedColumn<String>(
      'customer_name', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _customerPhoneMaskedMeta =
      const VerificationMeta('customerPhoneMasked');
  @override
  late final GeneratedColumn<String> customerPhoneMasked =
      GeneratedColumn<String>('customer_phone_masked', aliasedName, true,
          type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _pickupCodeMeta =
      const VerificationMeta('pickupCode');
  @override
  late final GeneratedColumn<String> pickupCode = GeneratedColumn<String>(
      'pickup_code', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _estimatedReadyMinutesMeta =
      const VerificationMeta('estimatedReadyMinutes');
  @override
  late final GeneratedColumn<int> estimatedReadyMinutes = GeneratedColumn<int>(
      'estimated_ready_minutes', aliasedName, true,
      type: DriftSqlType.int, requiredDuringInsert: false);
  static const VerificationMeta _customerNoteMeta =
      const VerificationMeta('customerNote');
  @override
  late final GeneratedColumn<String> customerNote = GeneratedColumn<String>(
      'customer_note', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _addressSnapshotJsonMeta =
      const VerificationMeta('addressSnapshotJson');
  @override
  late final GeneratedColumn<String> addressSnapshotJson =
      GeneratedColumn<String>('address_snapshot_json', aliasedName, true,
          type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _itemsJsonMeta =
      const VerificationMeta('itemsJson');
  @override
  late final GeneratedColumn<String> itemsJson = GeneratedColumn<String>(
      'items_json', aliasedName, false,
      type: DriftSqlType.string,
      requiredDuringInsert: false,
      defaultValue: const Constant('[]'));
  static const VerificationMeta _placedAtMeta =
      const VerificationMeta('placedAt');
  @override
  late final GeneratedColumn<DateTime> placedAt = GeneratedColumn<DateTime>(
      'placed_at', aliasedName, false,
      type: DriftSqlType.dateTime, requiredDuringInsert: true);
  static const VerificationMeta _acceptedAtMeta =
      const VerificationMeta('acceptedAt');
  @override
  late final GeneratedColumn<DateTime> acceptedAt = GeneratedColumn<DateTime>(
      'accepted_at', aliasedName, true,
      type: DriftSqlType.dateTime, requiredDuringInsert: false);
  static const VerificationMeta _completedAtMeta =
      const VerificationMeta('completedAt');
  @override
  late final GeneratedColumn<DateTime> completedAt = GeneratedColumn<DateTime>(
      'completed_at', aliasedName, true,
      type: DriftSqlType.dateTime, requiredDuringInsert: false);
  static const VerificationMeta _updatedAtMeta =
      const VerificationMeta('updatedAt');
  @override
  late final GeneratedColumn<DateTime> updatedAt = GeneratedColumn<DateTime>(
      'updated_at', aliasedName, false,
      type: DriftSqlType.dateTime, requiredDuringInsert: true);
  @override
  List<GeneratedColumn> get $columns => [
        id,
        storeId,
        orderNumber,
        status,
        fulfillmentType,
        paymentMethod,
        paymentStatus,
        subtotalPaise,
        deliveryFeePaise,
        totalPaise,
        itemCount,
        customerName,
        customerPhoneMasked,
        pickupCode,
        estimatedReadyMinutes,
        customerNote,
        addressSnapshotJson,
        itemsJson,
        placedAt,
        acceptedAt,
        completedAt,
        updatedAt
      ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'local_orders_today';
  @override
  VerificationContext validateIntegrity(Insertable<LocalOrderTodayRow> instance,
      {bool isInserting = false}) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('store_id')) {
      context.handle(_storeIdMeta,
          storeId.isAcceptableOrUnknown(data['store_id']!, _storeIdMeta));
    } else if (isInserting) {
      context.missing(_storeIdMeta);
    }
    if (data.containsKey('order_number')) {
      context.handle(
          _orderNumberMeta,
          orderNumber.isAcceptableOrUnknown(
              data['order_number']!, _orderNumberMeta));
    } else if (isInserting) {
      context.missing(_orderNumberMeta);
    }
    if (data.containsKey('status')) {
      context.handle(_statusMeta,
          status.isAcceptableOrUnknown(data['status']!, _statusMeta));
    } else if (isInserting) {
      context.missing(_statusMeta);
    }
    if (data.containsKey('fulfillment_type')) {
      context.handle(
          _fulfillmentTypeMeta,
          fulfillmentType.isAcceptableOrUnknown(
              data['fulfillment_type']!, _fulfillmentTypeMeta));
    } else if (isInserting) {
      context.missing(_fulfillmentTypeMeta);
    }
    if (data.containsKey('payment_method')) {
      context.handle(
          _paymentMethodMeta,
          paymentMethod.isAcceptableOrUnknown(
              data['payment_method']!, _paymentMethodMeta));
    } else if (isInserting) {
      context.missing(_paymentMethodMeta);
    }
    if (data.containsKey('payment_status')) {
      context.handle(
          _paymentStatusMeta,
          paymentStatus.isAcceptableOrUnknown(
              data['payment_status']!, _paymentStatusMeta));
    } else if (isInserting) {
      context.missing(_paymentStatusMeta);
    }
    if (data.containsKey('subtotal_paise')) {
      context.handle(
          _subtotalPaiseMeta,
          subtotalPaise.isAcceptableOrUnknown(
              data['subtotal_paise']!, _subtotalPaiseMeta));
    } else if (isInserting) {
      context.missing(_subtotalPaiseMeta);
    }
    if (data.containsKey('delivery_fee_paise')) {
      context.handle(
          _deliveryFeePaiseMeta,
          deliveryFeePaise.isAcceptableOrUnknown(
              data['delivery_fee_paise']!, _deliveryFeePaiseMeta));
    } else if (isInserting) {
      context.missing(_deliveryFeePaiseMeta);
    }
    if (data.containsKey('total_paise')) {
      context.handle(
          _totalPaiseMeta,
          totalPaise.isAcceptableOrUnknown(
              data['total_paise']!, _totalPaiseMeta));
    } else if (isInserting) {
      context.missing(_totalPaiseMeta);
    }
    if (data.containsKey('item_count')) {
      context.handle(_itemCountMeta,
          itemCount.isAcceptableOrUnknown(data['item_count']!, _itemCountMeta));
    } else if (isInserting) {
      context.missing(_itemCountMeta);
    }
    if (data.containsKey('customer_name')) {
      context.handle(
          _customerNameMeta,
          customerName.isAcceptableOrUnknown(
              data['customer_name']!, _customerNameMeta));
    }
    if (data.containsKey('customer_phone_masked')) {
      context.handle(
          _customerPhoneMaskedMeta,
          customerPhoneMasked.isAcceptableOrUnknown(
              data['customer_phone_masked']!, _customerPhoneMaskedMeta));
    }
    if (data.containsKey('pickup_code')) {
      context.handle(
          _pickupCodeMeta,
          pickupCode.isAcceptableOrUnknown(
              data['pickup_code']!, _pickupCodeMeta));
    }
    if (data.containsKey('estimated_ready_minutes')) {
      context.handle(
          _estimatedReadyMinutesMeta,
          estimatedReadyMinutes.isAcceptableOrUnknown(
              data['estimated_ready_minutes']!, _estimatedReadyMinutesMeta));
    }
    if (data.containsKey('customer_note')) {
      context.handle(
          _customerNoteMeta,
          customerNote.isAcceptableOrUnknown(
              data['customer_note']!, _customerNoteMeta));
    }
    if (data.containsKey('address_snapshot_json')) {
      context.handle(
          _addressSnapshotJsonMeta,
          addressSnapshotJson.isAcceptableOrUnknown(
              data['address_snapshot_json']!, _addressSnapshotJsonMeta));
    }
    if (data.containsKey('items_json')) {
      context.handle(_itemsJsonMeta,
          itemsJson.isAcceptableOrUnknown(data['items_json']!, _itemsJsonMeta));
    }
    if (data.containsKey('placed_at')) {
      context.handle(_placedAtMeta,
          placedAt.isAcceptableOrUnknown(data['placed_at']!, _placedAtMeta));
    } else if (isInserting) {
      context.missing(_placedAtMeta);
    }
    if (data.containsKey('accepted_at')) {
      context.handle(
          _acceptedAtMeta,
          acceptedAt.isAcceptableOrUnknown(
              data['accepted_at']!, _acceptedAtMeta));
    }
    if (data.containsKey('completed_at')) {
      context.handle(
          _completedAtMeta,
          completedAt.isAcceptableOrUnknown(
              data['completed_at']!, _completedAtMeta));
    }
    if (data.containsKey('updated_at')) {
      context.handle(_updatedAtMeta,
          updatedAt.isAcceptableOrUnknown(data['updated_at']!, _updatedAtMeta));
    } else if (isInserting) {
      context.missing(_updatedAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  LocalOrderTodayRow map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return LocalOrderTodayRow(
      id: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}id'])!,
      storeId: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}store_id'])!,
      orderNumber: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}order_number'])!,
      status: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}status'])!,
      fulfillmentType: attachedDatabase.typeMapping.read(
          DriftSqlType.string, data['${effectivePrefix}fulfillment_type'])!,
      paymentMethod: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}payment_method'])!,
      paymentStatus: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}payment_status'])!,
      subtotalPaise: attachedDatabase.typeMapping
          .read(DriftSqlType.int, data['${effectivePrefix}subtotal_paise'])!,
      deliveryFeePaise: attachedDatabase.typeMapping.read(
          DriftSqlType.int, data['${effectivePrefix}delivery_fee_paise'])!,
      totalPaise: attachedDatabase.typeMapping
          .read(DriftSqlType.int, data['${effectivePrefix}total_paise'])!,
      itemCount: attachedDatabase.typeMapping
          .read(DriftSqlType.int, data['${effectivePrefix}item_count'])!,
      customerName: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}customer_name']),
      customerPhoneMasked: attachedDatabase.typeMapping.read(
          DriftSqlType.string, data['${effectivePrefix}customer_phone_masked']),
      pickupCode: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}pickup_code']),
      estimatedReadyMinutes: attachedDatabase.typeMapping.read(
          DriftSqlType.int, data['${effectivePrefix}estimated_ready_minutes']),
      customerNote: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}customer_note']),
      addressSnapshotJson: attachedDatabase.typeMapping.read(
          DriftSqlType.string, data['${effectivePrefix}address_snapshot_json']),
      itemsJson: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}items_json'])!,
      placedAt: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}placed_at'])!,
      acceptedAt: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}accepted_at']),
      completedAt: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}completed_at']),
      updatedAt: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}updated_at'])!,
    );
  }

  @override
  $LocalOrdersTodayTable createAlias(String alias) {
    return $LocalOrdersTodayTable(attachedDatabase, alias);
  }
}

class LocalOrderTodayRow extends DataClass
    implements Insertable<LocalOrderTodayRow> {
  final String id;
  final String storeId;
  final String orderNumber;
  final String status;
  final String fulfillmentType;
  final String paymentMethod;
  final String paymentStatus;
  final int subtotalPaise;
  final int deliveryFeePaise;
  final int totalPaise;
  final int itemCount;
  final String? customerName;
  final String? customerPhoneMasked;
  final String? pickupCode;
  final int? estimatedReadyMinutes;
  final String? customerNote;
  final String? addressSnapshotJson;
  final String itemsJson;
  final DateTime placedAt;
  final DateTime? acceptedAt;
  final DateTime? completedAt;
  final DateTime updatedAt;
  const LocalOrderTodayRow(
      {required this.id,
      required this.storeId,
      required this.orderNumber,
      required this.status,
      required this.fulfillmentType,
      required this.paymentMethod,
      required this.paymentStatus,
      required this.subtotalPaise,
      required this.deliveryFeePaise,
      required this.totalPaise,
      required this.itemCount,
      this.customerName,
      this.customerPhoneMasked,
      this.pickupCode,
      this.estimatedReadyMinutes,
      this.customerNote,
      this.addressSnapshotJson,
      required this.itemsJson,
      required this.placedAt,
      this.acceptedAt,
      this.completedAt,
      required this.updatedAt});
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['store_id'] = Variable<String>(storeId);
    map['order_number'] = Variable<String>(orderNumber);
    map['status'] = Variable<String>(status);
    map['fulfillment_type'] = Variable<String>(fulfillmentType);
    map['payment_method'] = Variable<String>(paymentMethod);
    map['payment_status'] = Variable<String>(paymentStatus);
    map['subtotal_paise'] = Variable<int>(subtotalPaise);
    map['delivery_fee_paise'] = Variable<int>(deliveryFeePaise);
    map['total_paise'] = Variable<int>(totalPaise);
    map['item_count'] = Variable<int>(itemCount);
    if (!nullToAbsent || customerName != null) {
      map['customer_name'] = Variable<String>(customerName);
    }
    if (!nullToAbsent || customerPhoneMasked != null) {
      map['customer_phone_masked'] = Variable<String>(customerPhoneMasked);
    }
    if (!nullToAbsent || pickupCode != null) {
      map['pickup_code'] = Variable<String>(pickupCode);
    }
    if (!nullToAbsent || estimatedReadyMinutes != null) {
      map['estimated_ready_minutes'] = Variable<int>(estimatedReadyMinutes);
    }
    if (!nullToAbsent || customerNote != null) {
      map['customer_note'] = Variable<String>(customerNote);
    }
    if (!nullToAbsent || addressSnapshotJson != null) {
      map['address_snapshot_json'] = Variable<String>(addressSnapshotJson);
    }
    map['items_json'] = Variable<String>(itemsJson);
    map['placed_at'] = Variable<DateTime>(placedAt);
    if (!nullToAbsent || acceptedAt != null) {
      map['accepted_at'] = Variable<DateTime>(acceptedAt);
    }
    if (!nullToAbsent || completedAt != null) {
      map['completed_at'] = Variable<DateTime>(completedAt);
    }
    map['updated_at'] = Variable<DateTime>(updatedAt);
    return map;
  }

  LocalOrdersTodayCompanion toCompanion(bool nullToAbsent) {
    return LocalOrdersTodayCompanion(
      id: Value(id),
      storeId: Value(storeId),
      orderNumber: Value(orderNumber),
      status: Value(status),
      fulfillmentType: Value(fulfillmentType),
      paymentMethod: Value(paymentMethod),
      paymentStatus: Value(paymentStatus),
      subtotalPaise: Value(subtotalPaise),
      deliveryFeePaise: Value(deliveryFeePaise),
      totalPaise: Value(totalPaise),
      itemCount: Value(itemCount),
      customerName: customerName == null && nullToAbsent
          ? const Value.absent()
          : Value(customerName),
      customerPhoneMasked: customerPhoneMasked == null && nullToAbsent
          ? const Value.absent()
          : Value(customerPhoneMasked),
      pickupCode: pickupCode == null && nullToAbsent
          ? const Value.absent()
          : Value(pickupCode),
      estimatedReadyMinutes: estimatedReadyMinutes == null && nullToAbsent
          ? const Value.absent()
          : Value(estimatedReadyMinutes),
      customerNote: customerNote == null && nullToAbsent
          ? const Value.absent()
          : Value(customerNote),
      addressSnapshotJson: addressSnapshotJson == null && nullToAbsent
          ? const Value.absent()
          : Value(addressSnapshotJson),
      itemsJson: Value(itemsJson),
      placedAt: Value(placedAt),
      acceptedAt: acceptedAt == null && nullToAbsent
          ? const Value.absent()
          : Value(acceptedAt),
      completedAt: completedAt == null && nullToAbsent
          ? const Value.absent()
          : Value(completedAt),
      updatedAt: Value(updatedAt),
    );
  }

  factory LocalOrderTodayRow.fromJson(Map<String, dynamic> json,
      {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return LocalOrderTodayRow(
      id: serializer.fromJson<String>(json['id']),
      storeId: serializer.fromJson<String>(json['storeId']),
      orderNumber: serializer.fromJson<String>(json['orderNumber']),
      status: serializer.fromJson<String>(json['status']),
      fulfillmentType: serializer.fromJson<String>(json['fulfillmentType']),
      paymentMethod: serializer.fromJson<String>(json['paymentMethod']),
      paymentStatus: serializer.fromJson<String>(json['paymentStatus']),
      subtotalPaise: serializer.fromJson<int>(json['subtotalPaise']),
      deliveryFeePaise: serializer.fromJson<int>(json['deliveryFeePaise']),
      totalPaise: serializer.fromJson<int>(json['totalPaise']),
      itemCount: serializer.fromJson<int>(json['itemCount']),
      customerName: serializer.fromJson<String?>(json['customerName']),
      customerPhoneMasked:
          serializer.fromJson<String?>(json['customerPhoneMasked']),
      pickupCode: serializer.fromJson<String?>(json['pickupCode']),
      estimatedReadyMinutes:
          serializer.fromJson<int?>(json['estimatedReadyMinutes']),
      customerNote: serializer.fromJson<String?>(json['customerNote']),
      addressSnapshotJson:
          serializer.fromJson<String?>(json['addressSnapshotJson']),
      itemsJson: serializer.fromJson<String>(json['itemsJson']),
      placedAt: serializer.fromJson<DateTime>(json['placedAt']),
      acceptedAt: serializer.fromJson<DateTime?>(json['acceptedAt']),
      completedAt: serializer.fromJson<DateTime?>(json['completedAt']),
      updatedAt: serializer.fromJson<DateTime>(json['updatedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'storeId': serializer.toJson<String>(storeId),
      'orderNumber': serializer.toJson<String>(orderNumber),
      'status': serializer.toJson<String>(status),
      'fulfillmentType': serializer.toJson<String>(fulfillmentType),
      'paymentMethod': serializer.toJson<String>(paymentMethod),
      'paymentStatus': serializer.toJson<String>(paymentStatus),
      'subtotalPaise': serializer.toJson<int>(subtotalPaise),
      'deliveryFeePaise': serializer.toJson<int>(deliveryFeePaise),
      'totalPaise': serializer.toJson<int>(totalPaise),
      'itemCount': serializer.toJson<int>(itemCount),
      'customerName': serializer.toJson<String?>(customerName),
      'customerPhoneMasked': serializer.toJson<String?>(customerPhoneMasked),
      'pickupCode': serializer.toJson<String?>(pickupCode),
      'estimatedReadyMinutes': serializer.toJson<int?>(estimatedReadyMinutes),
      'customerNote': serializer.toJson<String?>(customerNote),
      'addressSnapshotJson': serializer.toJson<String?>(addressSnapshotJson),
      'itemsJson': serializer.toJson<String>(itemsJson),
      'placedAt': serializer.toJson<DateTime>(placedAt),
      'acceptedAt': serializer.toJson<DateTime?>(acceptedAt),
      'completedAt': serializer.toJson<DateTime?>(completedAt),
      'updatedAt': serializer.toJson<DateTime>(updatedAt),
    };
  }

  LocalOrderTodayRow copyWith(
          {String? id,
          String? storeId,
          String? orderNumber,
          String? status,
          String? fulfillmentType,
          String? paymentMethod,
          String? paymentStatus,
          int? subtotalPaise,
          int? deliveryFeePaise,
          int? totalPaise,
          int? itemCount,
          Value<String?> customerName = const Value.absent(),
          Value<String?> customerPhoneMasked = const Value.absent(),
          Value<String?> pickupCode = const Value.absent(),
          Value<int?> estimatedReadyMinutes = const Value.absent(),
          Value<String?> customerNote = const Value.absent(),
          Value<String?> addressSnapshotJson = const Value.absent(),
          String? itemsJson,
          DateTime? placedAt,
          Value<DateTime?> acceptedAt = const Value.absent(),
          Value<DateTime?> completedAt = const Value.absent(),
          DateTime? updatedAt}) =>
      LocalOrderTodayRow(
        id: id ?? this.id,
        storeId: storeId ?? this.storeId,
        orderNumber: orderNumber ?? this.orderNumber,
        status: status ?? this.status,
        fulfillmentType: fulfillmentType ?? this.fulfillmentType,
        paymentMethod: paymentMethod ?? this.paymentMethod,
        paymentStatus: paymentStatus ?? this.paymentStatus,
        subtotalPaise: subtotalPaise ?? this.subtotalPaise,
        deliveryFeePaise: deliveryFeePaise ?? this.deliveryFeePaise,
        totalPaise: totalPaise ?? this.totalPaise,
        itemCount: itemCount ?? this.itemCount,
        customerName:
            customerName.present ? customerName.value : this.customerName,
        customerPhoneMasked: customerPhoneMasked.present
            ? customerPhoneMasked.value
            : this.customerPhoneMasked,
        pickupCode: pickupCode.present ? pickupCode.value : this.pickupCode,
        estimatedReadyMinutes: estimatedReadyMinutes.present
            ? estimatedReadyMinutes.value
            : this.estimatedReadyMinutes,
        customerNote:
            customerNote.present ? customerNote.value : this.customerNote,
        addressSnapshotJson: addressSnapshotJson.present
            ? addressSnapshotJson.value
            : this.addressSnapshotJson,
        itemsJson: itemsJson ?? this.itemsJson,
        placedAt: placedAt ?? this.placedAt,
        acceptedAt: acceptedAt.present ? acceptedAt.value : this.acceptedAt,
        completedAt: completedAt.present ? completedAt.value : this.completedAt,
        updatedAt: updatedAt ?? this.updatedAt,
      );
  LocalOrderTodayRow copyWithCompanion(LocalOrdersTodayCompanion data) {
    return LocalOrderTodayRow(
      id: data.id.present ? data.id.value : this.id,
      storeId: data.storeId.present ? data.storeId.value : this.storeId,
      orderNumber:
          data.orderNumber.present ? data.orderNumber.value : this.orderNumber,
      status: data.status.present ? data.status.value : this.status,
      fulfillmentType: data.fulfillmentType.present
          ? data.fulfillmentType.value
          : this.fulfillmentType,
      paymentMethod: data.paymentMethod.present
          ? data.paymentMethod.value
          : this.paymentMethod,
      paymentStatus: data.paymentStatus.present
          ? data.paymentStatus.value
          : this.paymentStatus,
      subtotalPaise: data.subtotalPaise.present
          ? data.subtotalPaise.value
          : this.subtotalPaise,
      deliveryFeePaise: data.deliveryFeePaise.present
          ? data.deliveryFeePaise.value
          : this.deliveryFeePaise,
      totalPaise:
          data.totalPaise.present ? data.totalPaise.value : this.totalPaise,
      itemCount: data.itemCount.present ? data.itemCount.value : this.itemCount,
      customerName: data.customerName.present
          ? data.customerName.value
          : this.customerName,
      customerPhoneMasked: data.customerPhoneMasked.present
          ? data.customerPhoneMasked.value
          : this.customerPhoneMasked,
      pickupCode:
          data.pickupCode.present ? data.pickupCode.value : this.pickupCode,
      estimatedReadyMinutes: data.estimatedReadyMinutes.present
          ? data.estimatedReadyMinutes.value
          : this.estimatedReadyMinutes,
      customerNote: data.customerNote.present
          ? data.customerNote.value
          : this.customerNote,
      addressSnapshotJson: data.addressSnapshotJson.present
          ? data.addressSnapshotJson.value
          : this.addressSnapshotJson,
      itemsJson: data.itemsJson.present ? data.itemsJson.value : this.itemsJson,
      placedAt: data.placedAt.present ? data.placedAt.value : this.placedAt,
      acceptedAt:
          data.acceptedAt.present ? data.acceptedAt.value : this.acceptedAt,
      completedAt:
          data.completedAt.present ? data.completedAt.value : this.completedAt,
      updatedAt: data.updatedAt.present ? data.updatedAt.value : this.updatedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('LocalOrderTodayRow(')
          ..write('id: $id, ')
          ..write('storeId: $storeId, ')
          ..write('orderNumber: $orderNumber, ')
          ..write('status: $status, ')
          ..write('fulfillmentType: $fulfillmentType, ')
          ..write('paymentMethod: $paymentMethod, ')
          ..write('paymentStatus: $paymentStatus, ')
          ..write('subtotalPaise: $subtotalPaise, ')
          ..write('deliveryFeePaise: $deliveryFeePaise, ')
          ..write('totalPaise: $totalPaise, ')
          ..write('itemCount: $itemCount, ')
          ..write('customerName: $customerName, ')
          ..write('customerPhoneMasked: $customerPhoneMasked, ')
          ..write('pickupCode: $pickupCode, ')
          ..write('estimatedReadyMinutes: $estimatedReadyMinutes, ')
          ..write('customerNote: $customerNote, ')
          ..write('addressSnapshotJson: $addressSnapshotJson, ')
          ..write('itemsJson: $itemsJson, ')
          ..write('placedAt: $placedAt, ')
          ..write('acceptedAt: $acceptedAt, ')
          ..write('completedAt: $completedAt, ')
          ..write('updatedAt: $updatedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hashAll([
        id,
        storeId,
        orderNumber,
        status,
        fulfillmentType,
        paymentMethod,
        paymentStatus,
        subtotalPaise,
        deliveryFeePaise,
        totalPaise,
        itemCount,
        customerName,
        customerPhoneMasked,
        pickupCode,
        estimatedReadyMinutes,
        customerNote,
        addressSnapshotJson,
        itemsJson,
        placedAt,
        acceptedAt,
        completedAt,
        updatedAt
      ]);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is LocalOrderTodayRow &&
          other.id == this.id &&
          other.storeId == this.storeId &&
          other.orderNumber == this.orderNumber &&
          other.status == this.status &&
          other.fulfillmentType == this.fulfillmentType &&
          other.paymentMethod == this.paymentMethod &&
          other.paymentStatus == this.paymentStatus &&
          other.subtotalPaise == this.subtotalPaise &&
          other.deliveryFeePaise == this.deliveryFeePaise &&
          other.totalPaise == this.totalPaise &&
          other.itemCount == this.itemCount &&
          other.customerName == this.customerName &&
          other.customerPhoneMasked == this.customerPhoneMasked &&
          other.pickupCode == this.pickupCode &&
          other.estimatedReadyMinutes == this.estimatedReadyMinutes &&
          other.customerNote == this.customerNote &&
          other.addressSnapshotJson == this.addressSnapshotJson &&
          other.itemsJson == this.itemsJson &&
          other.placedAt == this.placedAt &&
          other.acceptedAt == this.acceptedAt &&
          other.completedAt == this.completedAt &&
          other.updatedAt == this.updatedAt);
}

class LocalOrdersTodayCompanion extends UpdateCompanion<LocalOrderTodayRow> {
  final Value<String> id;
  final Value<String> storeId;
  final Value<String> orderNumber;
  final Value<String> status;
  final Value<String> fulfillmentType;
  final Value<String> paymentMethod;
  final Value<String> paymentStatus;
  final Value<int> subtotalPaise;
  final Value<int> deliveryFeePaise;
  final Value<int> totalPaise;
  final Value<int> itemCount;
  final Value<String?> customerName;
  final Value<String?> customerPhoneMasked;
  final Value<String?> pickupCode;
  final Value<int?> estimatedReadyMinutes;
  final Value<String?> customerNote;
  final Value<String?> addressSnapshotJson;
  final Value<String> itemsJson;
  final Value<DateTime> placedAt;
  final Value<DateTime?> acceptedAt;
  final Value<DateTime?> completedAt;
  final Value<DateTime> updatedAt;
  final Value<int> rowid;
  const LocalOrdersTodayCompanion({
    this.id = const Value.absent(),
    this.storeId = const Value.absent(),
    this.orderNumber = const Value.absent(),
    this.status = const Value.absent(),
    this.fulfillmentType = const Value.absent(),
    this.paymentMethod = const Value.absent(),
    this.paymentStatus = const Value.absent(),
    this.subtotalPaise = const Value.absent(),
    this.deliveryFeePaise = const Value.absent(),
    this.totalPaise = const Value.absent(),
    this.itemCount = const Value.absent(),
    this.customerName = const Value.absent(),
    this.customerPhoneMasked = const Value.absent(),
    this.pickupCode = const Value.absent(),
    this.estimatedReadyMinutes = const Value.absent(),
    this.customerNote = const Value.absent(),
    this.addressSnapshotJson = const Value.absent(),
    this.itemsJson = const Value.absent(),
    this.placedAt = const Value.absent(),
    this.acceptedAt = const Value.absent(),
    this.completedAt = const Value.absent(),
    this.updatedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  LocalOrdersTodayCompanion.insert({
    required String id,
    required String storeId,
    required String orderNumber,
    required String status,
    required String fulfillmentType,
    required String paymentMethod,
    required String paymentStatus,
    required int subtotalPaise,
    required int deliveryFeePaise,
    required int totalPaise,
    required int itemCount,
    this.customerName = const Value.absent(),
    this.customerPhoneMasked = const Value.absent(),
    this.pickupCode = const Value.absent(),
    this.estimatedReadyMinutes = const Value.absent(),
    this.customerNote = const Value.absent(),
    this.addressSnapshotJson = const Value.absent(),
    this.itemsJson = const Value.absent(),
    required DateTime placedAt,
    this.acceptedAt = const Value.absent(),
    this.completedAt = const Value.absent(),
    required DateTime updatedAt,
    this.rowid = const Value.absent(),
  })  : id = Value(id),
        storeId = Value(storeId),
        orderNumber = Value(orderNumber),
        status = Value(status),
        fulfillmentType = Value(fulfillmentType),
        paymentMethod = Value(paymentMethod),
        paymentStatus = Value(paymentStatus),
        subtotalPaise = Value(subtotalPaise),
        deliveryFeePaise = Value(deliveryFeePaise),
        totalPaise = Value(totalPaise),
        itemCount = Value(itemCount),
        placedAt = Value(placedAt),
        updatedAt = Value(updatedAt);
  static Insertable<LocalOrderTodayRow> custom({
    Expression<String>? id,
    Expression<String>? storeId,
    Expression<String>? orderNumber,
    Expression<String>? status,
    Expression<String>? fulfillmentType,
    Expression<String>? paymentMethod,
    Expression<String>? paymentStatus,
    Expression<int>? subtotalPaise,
    Expression<int>? deliveryFeePaise,
    Expression<int>? totalPaise,
    Expression<int>? itemCount,
    Expression<String>? customerName,
    Expression<String>? customerPhoneMasked,
    Expression<String>? pickupCode,
    Expression<int>? estimatedReadyMinutes,
    Expression<String>? customerNote,
    Expression<String>? addressSnapshotJson,
    Expression<String>? itemsJson,
    Expression<DateTime>? placedAt,
    Expression<DateTime>? acceptedAt,
    Expression<DateTime>? completedAt,
    Expression<DateTime>? updatedAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (storeId != null) 'store_id': storeId,
      if (orderNumber != null) 'order_number': orderNumber,
      if (status != null) 'status': status,
      if (fulfillmentType != null) 'fulfillment_type': fulfillmentType,
      if (paymentMethod != null) 'payment_method': paymentMethod,
      if (paymentStatus != null) 'payment_status': paymentStatus,
      if (subtotalPaise != null) 'subtotal_paise': subtotalPaise,
      if (deliveryFeePaise != null) 'delivery_fee_paise': deliveryFeePaise,
      if (totalPaise != null) 'total_paise': totalPaise,
      if (itemCount != null) 'item_count': itemCount,
      if (customerName != null) 'customer_name': customerName,
      if (customerPhoneMasked != null)
        'customer_phone_masked': customerPhoneMasked,
      if (pickupCode != null) 'pickup_code': pickupCode,
      if (estimatedReadyMinutes != null)
        'estimated_ready_minutes': estimatedReadyMinutes,
      if (customerNote != null) 'customer_note': customerNote,
      if (addressSnapshotJson != null)
        'address_snapshot_json': addressSnapshotJson,
      if (itemsJson != null) 'items_json': itemsJson,
      if (placedAt != null) 'placed_at': placedAt,
      if (acceptedAt != null) 'accepted_at': acceptedAt,
      if (completedAt != null) 'completed_at': completedAt,
      if (updatedAt != null) 'updated_at': updatedAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  LocalOrdersTodayCompanion copyWith(
      {Value<String>? id,
      Value<String>? storeId,
      Value<String>? orderNumber,
      Value<String>? status,
      Value<String>? fulfillmentType,
      Value<String>? paymentMethod,
      Value<String>? paymentStatus,
      Value<int>? subtotalPaise,
      Value<int>? deliveryFeePaise,
      Value<int>? totalPaise,
      Value<int>? itemCount,
      Value<String?>? customerName,
      Value<String?>? customerPhoneMasked,
      Value<String?>? pickupCode,
      Value<int?>? estimatedReadyMinutes,
      Value<String?>? customerNote,
      Value<String?>? addressSnapshotJson,
      Value<String>? itemsJson,
      Value<DateTime>? placedAt,
      Value<DateTime?>? acceptedAt,
      Value<DateTime?>? completedAt,
      Value<DateTime>? updatedAt,
      Value<int>? rowid}) {
    return LocalOrdersTodayCompanion(
      id: id ?? this.id,
      storeId: storeId ?? this.storeId,
      orderNumber: orderNumber ?? this.orderNumber,
      status: status ?? this.status,
      fulfillmentType: fulfillmentType ?? this.fulfillmentType,
      paymentMethod: paymentMethod ?? this.paymentMethod,
      paymentStatus: paymentStatus ?? this.paymentStatus,
      subtotalPaise: subtotalPaise ?? this.subtotalPaise,
      deliveryFeePaise: deliveryFeePaise ?? this.deliveryFeePaise,
      totalPaise: totalPaise ?? this.totalPaise,
      itemCount: itemCount ?? this.itemCount,
      customerName: customerName ?? this.customerName,
      customerPhoneMasked: customerPhoneMasked ?? this.customerPhoneMasked,
      pickupCode: pickupCode ?? this.pickupCode,
      estimatedReadyMinutes:
          estimatedReadyMinutes ?? this.estimatedReadyMinutes,
      customerNote: customerNote ?? this.customerNote,
      addressSnapshotJson: addressSnapshotJson ?? this.addressSnapshotJson,
      itemsJson: itemsJson ?? this.itemsJson,
      placedAt: placedAt ?? this.placedAt,
      acceptedAt: acceptedAt ?? this.acceptedAt,
      completedAt: completedAt ?? this.completedAt,
      updatedAt: updatedAt ?? this.updatedAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (storeId.present) {
      map['store_id'] = Variable<String>(storeId.value);
    }
    if (orderNumber.present) {
      map['order_number'] = Variable<String>(orderNumber.value);
    }
    if (status.present) {
      map['status'] = Variable<String>(status.value);
    }
    if (fulfillmentType.present) {
      map['fulfillment_type'] = Variable<String>(fulfillmentType.value);
    }
    if (paymentMethod.present) {
      map['payment_method'] = Variable<String>(paymentMethod.value);
    }
    if (paymentStatus.present) {
      map['payment_status'] = Variable<String>(paymentStatus.value);
    }
    if (subtotalPaise.present) {
      map['subtotal_paise'] = Variable<int>(subtotalPaise.value);
    }
    if (deliveryFeePaise.present) {
      map['delivery_fee_paise'] = Variable<int>(deliveryFeePaise.value);
    }
    if (totalPaise.present) {
      map['total_paise'] = Variable<int>(totalPaise.value);
    }
    if (itemCount.present) {
      map['item_count'] = Variable<int>(itemCount.value);
    }
    if (customerName.present) {
      map['customer_name'] = Variable<String>(customerName.value);
    }
    if (customerPhoneMasked.present) {
      map['customer_phone_masked'] =
          Variable<String>(customerPhoneMasked.value);
    }
    if (pickupCode.present) {
      map['pickup_code'] = Variable<String>(pickupCode.value);
    }
    if (estimatedReadyMinutes.present) {
      map['estimated_ready_minutes'] =
          Variable<int>(estimatedReadyMinutes.value);
    }
    if (customerNote.present) {
      map['customer_note'] = Variable<String>(customerNote.value);
    }
    if (addressSnapshotJson.present) {
      map['address_snapshot_json'] =
          Variable<String>(addressSnapshotJson.value);
    }
    if (itemsJson.present) {
      map['items_json'] = Variable<String>(itemsJson.value);
    }
    if (placedAt.present) {
      map['placed_at'] = Variable<DateTime>(placedAt.value);
    }
    if (acceptedAt.present) {
      map['accepted_at'] = Variable<DateTime>(acceptedAt.value);
    }
    if (completedAt.present) {
      map['completed_at'] = Variable<DateTime>(completedAt.value);
    }
    if (updatedAt.present) {
      map['updated_at'] = Variable<DateTime>(updatedAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('LocalOrdersTodayCompanion(')
          ..write('id: $id, ')
          ..write('storeId: $storeId, ')
          ..write('orderNumber: $orderNumber, ')
          ..write('status: $status, ')
          ..write('fulfillmentType: $fulfillmentType, ')
          ..write('paymentMethod: $paymentMethod, ')
          ..write('paymentStatus: $paymentStatus, ')
          ..write('subtotalPaise: $subtotalPaise, ')
          ..write('deliveryFeePaise: $deliveryFeePaise, ')
          ..write('totalPaise: $totalPaise, ')
          ..write('itemCount: $itemCount, ')
          ..write('customerName: $customerName, ')
          ..write('customerPhoneMasked: $customerPhoneMasked, ')
          ..write('pickupCode: $pickupCode, ')
          ..write('estimatedReadyMinutes: $estimatedReadyMinutes, ')
          ..write('customerNote: $customerNote, ')
          ..write('addressSnapshotJson: $addressSnapshotJson, ')
          ..write('itemsJson: $itemsJson, ')
          ..write('placedAt: $placedAt, ')
          ..write('acceptedAt: $acceptedAt, ')
          ..write('completedAt: $completedAt, ')
          ..write('updatedAt: $updatedAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $PendingMutationsTable extends PendingMutations
    with TableInfo<$PendingMutationsTable, PendingMutationRow> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $PendingMutationsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _sequenceMeta =
      const VerificationMeta('sequence');
  @override
  late final GeneratedColumn<int> sequence = GeneratedColumn<int>(
      'sequence', aliasedName, false,
      hasAutoIncrement: true,
      type: DriftSqlType.int,
      requiredDuringInsert: false,
      defaultConstraints:
          GeneratedColumn.constraintIsAlways('PRIMARY KEY AUTOINCREMENT'));
  static const VerificationMeta _mutationIdMeta =
      const VerificationMeta('mutationId');
  @override
  late final GeneratedColumn<String> mutationId = GeneratedColumn<String>(
      'mutation_id', aliasedName, false,
      type: DriftSqlType.string,
      requiredDuringInsert: true,
      defaultConstraints: GeneratedColumn.constraintIsAlways('UNIQUE'));
  static const VerificationMeta _storeIdMeta =
      const VerificationMeta('storeId');
  @override
  late final GeneratedColumn<String> storeId = GeneratedColumn<String>(
      'store_id', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _entityTypeMeta =
      const VerificationMeta('entityType');
  @override
  late final GeneratedColumn<String> entityType = GeneratedColumn<String>(
      'entity_type', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _entityIdMeta =
      const VerificationMeta('entityId');
  @override
  late final GeneratedColumn<String> entityId = GeneratedColumn<String>(
      'entity_id', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _mutationTypeMeta =
      const VerificationMeta('mutationType');
  @override
  late final GeneratedColumn<String> mutationType = GeneratedColumn<String>(
      'mutation_type', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _payloadJsonMeta =
      const VerificationMeta('payloadJson');
  @override
  late final GeneratedColumn<String> payloadJson = GeneratedColumn<String>(
      'payload_json', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _statusMeta = const VerificationMeta('status');
  @override
  late final GeneratedColumn<String> status = GeneratedColumn<String>(
      'status', aliasedName, false,
      type: DriftSqlType.string,
      requiredDuringInsert: false,
      defaultValue: const Constant('PENDING'));
  static const VerificationMeta _retryCountMeta =
      const VerificationMeta('retryCount');
  @override
  late final GeneratedColumn<int> retryCount = GeneratedColumn<int>(
      'retry_count', aliasedName, false,
      type: DriftSqlType.int,
      requiredDuringInsert: false,
      defaultValue: const Constant(0));
  static const VerificationMeta _lastErrorMeta =
      const VerificationMeta('lastError');
  @override
  late final GeneratedColumn<String> lastError = GeneratedColumn<String>(
      'last_error', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _createdAtMeta =
      const VerificationMeta('createdAt');
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
      'created_at', aliasedName, false,
      type: DriftSqlType.dateTime, requiredDuringInsert: true);
  static const VerificationMeta _nextRetryAtMeta =
      const VerificationMeta('nextRetryAt');
  @override
  late final GeneratedColumn<DateTime> nextRetryAt = GeneratedColumn<DateTime>(
      'next_retry_at', aliasedName, true,
      type: DriftSqlType.dateTime, requiredDuringInsert: false);
  @override
  List<GeneratedColumn> get $columns => [
        sequence,
        mutationId,
        storeId,
        entityType,
        entityId,
        mutationType,
        payloadJson,
        status,
        retryCount,
        lastError,
        createdAt,
        nextRetryAt
      ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'pending_mutations';
  @override
  VerificationContext validateIntegrity(Insertable<PendingMutationRow> instance,
      {bool isInserting = false}) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('sequence')) {
      context.handle(_sequenceMeta,
          sequence.isAcceptableOrUnknown(data['sequence']!, _sequenceMeta));
    }
    if (data.containsKey('mutation_id')) {
      context.handle(
          _mutationIdMeta,
          mutationId.isAcceptableOrUnknown(
              data['mutation_id']!, _mutationIdMeta));
    } else if (isInserting) {
      context.missing(_mutationIdMeta);
    }
    if (data.containsKey('store_id')) {
      context.handle(_storeIdMeta,
          storeId.isAcceptableOrUnknown(data['store_id']!, _storeIdMeta));
    } else if (isInserting) {
      context.missing(_storeIdMeta);
    }
    if (data.containsKey('entity_type')) {
      context.handle(
          _entityTypeMeta,
          entityType.isAcceptableOrUnknown(
              data['entity_type']!, _entityTypeMeta));
    } else if (isInserting) {
      context.missing(_entityTypeMeta);
    }
    if (data.containsKey('entity_id')) {
      context.handle(_entityIdMeta,
          entityId.isAcceptableOrUnknown(data['entity_id']!, _entityIdMeta));
    } else if (isInserting) {
      context.missing(_entityIdMeta);
    }
    if (data.containsKey('mutation_type')) {
      context.handle(
          _mutationTypeMeta,
          mutationType.isAcceptableOrUnknown(
              data['mutation_type']!, _mutationTypeMeta));
    } else if (isInserting) {
      context.missing(_mutationTypeMeta);
    }
    if (data.containsKey('payload_json')) {
      context.handle(
          _payloadJsonMeta,
          payloadJson.isAcceptableOrUnknown(
              data['payload_json']!, _payloadJsonMeta));
    } else if (isInserting) {
      context.missing(_payloadJsonMeta);
    }
    if (data.containsKey('status')) {
      context.handle(_statusMeta,
          status.isAcceptableOrUnknown(data['status']!, _statusMeta));
    }
    if (data.containsKey('retry_count')) {
      context.handle(
          _retryCountMeta,
          retryCount.isAcceptableOrUnknown(
              data['retry_count']!, _retryCountMeta));
    }
    if (data.containsKey('last_error')) {
      context.handle(_lastErrorMeta,
          lastError.isAcceptableOrUnknown(data['last_error']!, _lastErrorMeta));
    }
    if (data.containsKey('created_at')) {
      context.handle(_createdAtMeta,
          createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta));
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    if (data.containsKey('next_retry_at')) {
      context.handle(
          _nextRetryAtMeta,
          nextRetryAt.isAcceptableOrUnknown(
              data['next_retry_at']!, _nextRetryAtMeta));
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {sequence};
  @override
  PendingMutationRow map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return PendingMutationRow(
      sequence: attachedDatabase.typeMapping
          .read(DriftSqlType.int, data['${effectivePrefix}sequence'])!,
      mutationId: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}mutation_id'])!,
      storeId: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}store_id'])!,
      entityType: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}entity_type'])!,
      entityId: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}entity_id'])!,
      mutationType: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}mutation_type'])!,
      payloadJson: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}payload_json'])!,
      status: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}status'])!,
      retryCount: attachedDatabase.typeMapping
          .read(DriftSqlType.int, data['${effectivePrefix}retry_count'])!,
      lastError: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}last_error']),
      createdAt: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}created_at'])!,
      nextRetryAt: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}next_retry_at']),
    );
  }

  @override
  $PendingMutationsTable createAlias(String alias) {
    return $PendingMutationsTable(attachedDatabase, alias);
  }
}

class PendingMutationRow extends DataClass
    implements Insertable<PendingMutationRow> {
  final int sequence;
  final String mutationId;
  final String storeId;
  final String entityType;
  final String entityId;
  final String mutationType;
  final String payloadJson;
  final String status;
  final int retryCount;
  final String? lastError;
  final DateTime createdAt;
  final DateTime? nextRetryAt;
  const PendingMutationRow(
      {required this.sequence,
      required this.mutationId,
      required this.storeId,
      required this.entityType,
      required this.entityId,
      required this.mutationType,
      required this.payloadJson,
      required this.status,
      required this.retryCount,
      this.lastError,
      required this.createdAt,
      this.nextRetryAt});
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['sequence'] = Variable<int>(sequence);
    map['mutation_id'] = Variable<String>(mutationId);
    map['store_id'] = Variable<String>(storeId);
    map['entity_type'] = Variable<String>(entityType);
    map['entity_id'] = Variable<String>(entityId);
    map['mutation_type'] = Variable<String>(mutationType);
    map['payload_json'] = Variable<String>(payloadJson);
    map['status'] = Variable<String>(status);
    map['retry_count'] = Variable<int>(retryCount);
    if (!nullToAbsent || lastError != null) {
      map['last_error'] = Variable<String>(lastError);
    }
    map['created_at'] = Variable<DateTime>(createdAt);
    if (!nullToAbsent || nextRetryAt != null) {
      map['next_retry_at'] = Variable<DateTime>(nextRetryAt);
    }
    return map;
  }

  PendingMutationsCompanion toCompanion(bool nullToAbsent) {
    return PendingMutationsCompanion(
      sequence: Value(sequence),
      mutationId: Value(mutationId),
      storeId: Value(storeId),
      entityType: Value(entityType),
      entityId: Value(entityId),
      mutationType: Value(mutationType),
      payloadJson: Value(payloadJson),
      status: Value(status),
      retryCount: Value(retryCount),
      lastError: lastError == null && nullToAbsent
          ? const Value.absent()
          : Value(lastError),
      createdAt: Value(createdAt),
      nextRetryAt: nextRetryAt == null && nullToAbsent
          ? const Value.absent()
          : Value(nextRetryAt),
    );
  }

  factory PendingMutationRow.fromJson(Map<String, dynamic> json,
      {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return PendingMutationRow(
      sequence: serializer.fromJson<int>(json['sequence']),
      mutationId: serializer.fromJson<String>(json['mutationId']),
      storeId: serializer.fromJson<String>(json['storeId']),
      entityType: serializer.fromJson<String>(json['entityType']),
      entityId: serializer.fromJson<String>(json['entityId']),
      mutationType: serializer.fromJson<String>(json['mutationType']),
      payloadJson: serializer.fromJson<String>(json['payloadJson']),
      status: serializer.fromJson<String>(json['status']),
      retryCount: serializer.fromJson<int>(json['retryCount']),
      lastError: serializer.fromJson<String?>(json['lastError']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
      nextRetryAt: serializer.fromJson<DateTime?>(json['nextRetryAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'sequence': serializer.toJson<int>(sequence),
      'mutationId': serializer.toJson<String>(mutationId),
      'storeId': serializer.toJson<String>(storeId),
      'entityType': serializer.toJson<String>(entityType),
      'entityId': serializer.toJson<String>(entityId),
      'mutationType': serializer.toJson<String>(mutationType),
      'payloadJson': serializer.toJson<String>(payloadJson),
      'status': serializer.toJson<String>(status),
      'retryCount': serializer.toJson<int>(retryCount),
      'lastError': serializer.toJson<String?>(lastError),
      'createdAt': serializer.toJson<DateTime>(createdAt),
      'nextRetryAt': serializer.toJson<DateTime?>(nextRetryAt),
    };
  }

  PendingMutationRow copyWith(
          {int? sequence,
          String? mutationId,
          String? storeId,
          String? entityType,
          String? entityId,
          String? mutationType,
          String? payloadJson,
          String? status,
          int? retryCount,
          Value<String?> lastError = const Value.absent(),
          DateTime? createdAt,
          Value<DateTime?> nextRetryAt = const Value.absent()}) =>
      PendingMutationRow(
        sequence: sequence ?? this.sequence,
        mutationId: mutationId ?? this.mutationId,
        storeId: storeId ?? this.storeId,
        entityType: entityType ?? this.entityType,
        entityId: entityId ?? this.entityId,
        mutationType: mutationType ?? this.mutationType,
        payloadJson: payloadJson ?? this.payloadJson,
        status: status ?? this.status,
        retryCount: retryCount ?? this.retryCount,
        lastError: lastError.present ? lastError.value : this.lastError,
        createdAt: createdAt ?? this.createdAt,
        nextRetryAt: nextRetryAt.present ? nextRetryAt.value : this.nextRetryAt,
      );
  PendingMutationRow copyWithCompanion(PendingMutationsCompanion data) {
    return PendingMutationRow(
      sequence: data.sequence.present ? data.sequence.value : this.sequence,
      mutationId:
          data.mutationId.present ? data.mutationId.value : this.mutationId,
      storeId: data.storeId.present ? data.storeId.value : this.storeId,
      entityType:
          data.entityType.present ? data.entityType.value : this.entityType,
      entityId: data.entityId.present ? data.entityId.value : this.entityId,
      mutationType: data.mutationType.present
          ? data.mutationType.value
          : this.mutationType,
      payloadJson:
          data.payloadJson.present ? data.payloadJson.value : this.payloadJson,
      status: data.status.present ? data.status.value : this.status,
      retryCount:
          data.retryCount.present ? data.retryCount.value : this.retryCount,
      lastError: data.lastError.present ? data.lastError.value : this.lastError,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
      nextRetryAt:
          data.nextRetryAt.present ? data.nextRetryAt.value : this.nextRetryAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('PendingMutationRow(')
          ..write('sequence: $sequence, ')
          ..write('mutationId: $mutationId, ')
          ..write('storeId: $storeId, ')
          ..write('entityType: $entityType, ')
          ..write('entityId: $entityId, ')
          ..write('mutationType: $mutationType, ')
          ..write('payloadJson: $payloadJson, ')
          ..write('status: $status, ')
          ..write('retryCount: $retryCount, ')
          ..write('lastError: $lastError, ')
          ..write('createdAt: $createdAt, ')
          ..write('nextRetryAt: $nextRetryAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
      sequence,
      mutationId,
      storeId,
      entityType,
      entityId,
      mutationType,
      payloadJson,
      status,
      retryCount,
      lastError,
      createdAt,
      nextRetryAt);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is PendingMutationRow &&
          other.sequence == this.sequence &&
          other.mutationId == this.mutationId &&
          other.storeId == this.storeId &&
          other.entityType == this.entityType &&
          other.entityId == this.entityId &&
          other.mutationType == this.mutationType &&
          other.payloadJson == this.payloadJson &&
          other.status == this.status &&
          other.retryCount == this.retryCount &&
          other.lastError == this.lastError &&
          other.createdAt == this.createdAt &&
          other.nextRetryAt == this.nextRetryAt);
}

class PendingMutationsCompanion extends UpdateCompanion<PendingMutationRow> {
  final Value<int> sequence;
  final Value<String> mutationId;
  final Value<String> storeId;
  final Value<String> entityType;
  final Value<String> entityId;
  final Value<String> mutationType;
  final Value<String> payloadJson;
  final Value<String> status;
  final Value<int> retryCount;
  final Value<String?> lastError;
  final Value<DateTime> createdAt;
  final Value<DateTime?> nextRetryAt;
  const PendingMutationsCompanion({
    this.sequence = const Value.absent(),
    this.mutationId = const Value.absent(),
    this.storeId = const Value.absent(),
    this.entityType = const Value.absent(),
    this.entityId = const Value.absent(),
    this.mutationType = const Value.absent(),
    this.payloadJson = const Value.absent(),
    this.status = const Value.absent(),
    this.retryCount = const Value.absent(),
    this.lastError = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.nextRetryAt = const Value.absent(),
  });
  PendingMutationsCompanion.insert({
    this.sequence = const Value.absent(),
    required String mutationId,
    required String storeId,
    required String entityType,
    required String entityId,
    required String mutationType,
    required String payloadJson,
    this.status = const Value.absent(),
    this.retryCount = const Value.absent(),
    this.lastError = const Value.absent(),
    required DateTime createdAt,
    this.nextRetryAt = const Value.absent(),
  })  : mutationId = Value(mutationId),
        storeId = Value(storeId),
        entityType = Value(entityType),
        entityId = Value(entityId),
        mutationType = Value(mutationType),
        payloadJson = Value(payloadJson),
        createdAt = Value(createdAt);
  static Insertable<PendingMutationRow> custom({
    Expression<int>? sequence,
    Expression<String>? mutationId,
    Expression<String>? storeId,
    Expression<String>? entityType,
    Expression<String>? entityId,
    Expression<String>? mutationType,
    Expression<String>? payloadJson,
    Expression<String>? status,
    Expression<int>? retryCount,
    Expression<String>? lastError,
    Expression<DateTime>? createdAt,
    Expression<DateTime>? nextRetryAt,
  }) {
    return RawValuesInsertable({
      if (sequence != null) 'sequence': sequence,
      if (mutationId != null) 'mutation_id': mutationId,
      if (storeId != null) 'store_id': storeId,
      if (entityType != null) 'entity_type': entityType,
      if (entityId != null) 'entity_id': entityId,
      if (mutationType != null) 'mutation_type': mutationType,
      if (payloadJson != null) 'payload_json': payloadJson,
      if (status != null) 'status': status,
      if (retryCount != null) 'retry_count': retryCount,
      if (lastError != null) 'last_error': lastError,
      if (createdAt != null) 'created_at': createdAt,
      if (nextRetryAt != null) 'next_retry_at': nextRetryAt,
    });
  }

  PendingMutationsCompanion copyWith(
      {Value<int>? sequence,
      Value<String>? mutationId,
      Value<String>? storeId,
      Value<String>? entityType,
      Value<String>? entityId,
      Value<String>? mutationType,
      Value<String>? payloadJson,
      Value<String>? status,
      Value<int>? retryCount,
      Value<String?>? lastError,
      Value<DateTime>? createdAt,
      Value<DateTime?>? nextRetryAt}) {
    return PendingMutationsCompanion(
      sequence: sequence ?? this.sequence,
      mutationId: mutationId ?? this.mutationId,
      storeId: storeId ?? this.storeId,
      entityType: entityType ?? this.entityType,
      entityId: entityId ?? this.entityId,
      mutationType: mutationType ?? this.mutationType,
      payloadJson: payloadJson ?? this.payloadJson,
      status: status ?? this.status,
      retryCount: retryCount ?? this.retryCount,
      lastError: lastError ?? this.lastError,
      createdAt: createdAt ?? this.createdAt,
      nextRetryAt: nextRetryAt ?? this.nextRetryAt,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (sequence.present) {
      map['sequence'] = Variable<int>(sequence.value);
    }
    if (mutationId.present) {
      map['mutation_id'] = Variable<String>(mutationId.value);
    }
    if (storeId.present) {
      map['store_id'] = Variable<String>(storeId.value);
    }
    if (entityType.present) {
      map['entity_type'] = Variable<String>(entityType.value);
    }
    if (entityId.present) {
      map['entity_id'] = Variable<String>(entityId.value);
    }
    if (mutationType.present) {
      map['mutation_type'] = Variable<String>(mutationType.value);
    }
    if (payloadJson.present) {
      map['payload_json'] = Variable<String>(payloadJson.value);
    }
    if (status.present) {
      map['status'] = Variable<String>(status.value);
    }
    if (retryCount.present) {
      map['retry_count'] = Variable<int>(retryCount.value);
    }
    if (lastError.present) {
      map['last_error'] = Variable<String>(lastError.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (nextRetryAt.present) {
      map['next_retry_at'] = Variable<DateTime>(nextRetryAt.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('PendingMutationsCompanion(')
          ..write('sequence: $sequence, ')
          ..write('mutationId: $mutationId, ')
          ..write('storeId: $storeId, ')
          ..write('entityType: $entityType, ')
          ..write('entityId: $entityId, ')
          ..write('mutationType: $mutationType, ')
          ..write('payloadJson: $payloadJson, ')
          ..write('status: $status, ')
          ..write('retryCount: $retryCount, ')
          ..write('lastError: $lastError, ')
          ..write('createdAt: $createdAt, ')
          ..write('nextRetryAt: $nextRetryAt')
          ..write(')'))
        .toString();
  }
}

class $SyncMetadataTable extends SyncMetadata
    with TableInfo<$SyncMetadataTable, SyncMetadataRow> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $SyncMetadataTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _keyMeta = const VerificationMeta('key');
  @override
  late final GeneratedColumn<String> key = GeneratedColumn<String>(
      'key', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _valueMeta = const VerificationMeta('value');
  @override
  late final GeneratedColumn<String> value = GeneratedColumn<String>(
      'value', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _updatedAtMeta =
      const VerificationMeta('updatedAt');
  @override
  late final GeneratedColumn<DateTime> updatedAt = GeneratedColumn<DateTime>(
      'updated_at', aliasedName, false,
      type: DriftSqlType.dateTime, requiredDuringInsert: true);
  @override
  List<GeneratedColumn> get $columns => [key, value, updatedAt];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'sync_metadata';
  @override
  VerificationContext validateIntegrity(Insertable<SyncMetadataRow> instance,
      {bool isInserting = false}) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('key')) {
      context.handle(
          _keyMeta, key.isAcceptableOrUnknown(data['key']!, _keyMeta));
    } else if (isInserting) {
      context.missing(_keyMeta);
    }
    if (data.containsKey('value')) {
      context.handle(
          _valueMeta, value.isAcceptableOrUnknown(data['value']!, _valueMeta));
    } else if (isInserting) {
      context.missing(_valueMeta);
    }
    if (data.containsKey('updated_at')) {
      context.handle(_updatedAtMeta,
          updatedAt.isAcceptableOrUnknown(data['updated_at']!, _updatedAtMeta));
    } else if (isInserting) {
      context.missing(_updatedAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {key};
  @override
  SyncMetadataRow map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return SyncMetadataRow(
      key: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}key'])!,
      value: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}value'])!,
      updatedAt: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}updated_at'])!,
    );
  }

  @override
  $SyncMetadataTable createAlias(String alias) {
    return $SyncMetadataTable(attachedDatabase, alias);
  }
}

class SyncMetadataRow extends DataClass implements Insertable<SyncMetadataRow> {
  final String key;
  final String value;
  final DateTime updatedAt;
  const SyncMetadataRow(
      {required this.key, required this.value, required this.updatedAt});
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['key'] = Variable<String>(key);
    map['value'] = Variable<String>(value);
    map['updated_at'] = Variable<DateTime>(updatedAt);
    return map;
  }

  SyncMetadataCompanion toCompanion(bool nullToAbsent) {
    return SyncMetadataCompanion(
      key: Value(key),
      value: Value(value),
      updatedAt: Value(updatedAt),
    );
  }

  factory SyncMetadataRow.fromJson(Map<String, dynamic> json,
      {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return SyncMetadataRow(
      key: serializer.fromJson<String>(json['key']),
      value: serializer.fromJson<String>(json['value']),
      updatedAt: serializer.fromJson<DateTime>(json['updatedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'key': serializer.toJson<String>(key),
      'value': serializer.toJson<String>(value),
      'updatedAt': serializer.toJson<DateTime>(updatedAt),
    };
  }

  SyncMetadataRow copyWith({String? key, String? value, DateTime? updatedAt}) =>
      SyncMetadataRow(
        key: key ?? this.key,
        value: value ?? this.value,
        updatedAt: updatedAt ?? this.updatedAt,
      );
  SyncMetadataRow copyWithCompanion(SyncMetadataCompanion data) {
    return SyncMetadataRow(
      key: data.key.present ? data.key.value : this.key,
      value: data.value.present ? data.value.value : this.value,
      updatedAt: data.updatedAt.present ? data.updatedAt.value : this.updatedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('SyncMetadataRow(')
          ..write('key: $key, ')
          ..write('value: $value, ')
          ..write('updatedAt: $updatedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(key, value, updatedAt);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is SyncMetadataRow &&
          other.key == this.key &&
          other.value == this.value &&
          other.updatedAt == this.updatedAt);
}

class SyncMetadataCompanion extends UpdateCompanion<SyncMetadataRow> {
  final Value<String> key;
  final Value<String> value;
  final Value<DateTime> updatedAt;
  final Value<int> rowid;
  const SyncMetadataCompanion({
    this.key = const Value.absent(),
    this.value = const Value.absent(),
    this.updatedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  SyncMetadataCompanion.insert({
    required String key,
    required String value,
    required DateTime updatedAt,
    this.rowid = const Value.absent(),
  })  : key = Value(key),
        value = Value(value),
        updatedAt = Value(updatedAt);
  static Insertable<SyncMetadataRow> custom({
    Expression<String>? key,
    Expression<String>? value,
    Expression<DateTime>? updatedAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (key != null) 'key': key,
      if (value != null) 'value': value,
      if (updatedAt != null) 'updated_at': updatedAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  SyncMetadataCompanion copyWith(
      {Value<String>? key,
      Value<String>? value,
      Value<DateTime>? updatedAt,
      Value<int>? rowid}) {
    return SyncMetadataCompanion(
      key: key ?? this.key,
      value: value ?? this.value,
      updatedAt: updatedAt ?? this.updatedAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (key.present) {
      map['key'] = Variable<String>(key.value);
    }
    if (value.present) {
      map['value'] = Variable<String>(value.value);
    }
    if (updatedAt.present) {
      map['updated_at'] = Variable<DateTime>(updatedAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('SyncMetadataCompanion(')
          ..write('key: $key, ')
          ..write('value: $value, ')
          ..write('updatedAt: $updatedAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

abstract class _$OwnerDatabase extends GeneratedDatabase {
  _$OwnerDatabase(QueryExecutor e) : super(e);
  $OwnerDatabaseManager get managers => $OwnerDatabaseManager(this);
  late final $LocalStoreProductsTable localStoreProducts =
      $LocalStoreProductsTable(this);
  late final $LocalOrdersTodayTable localOrdersToday =
      $LocalOrdersTodayTable(this);
  late final $PendingMutationsTable pendingMutations =
      $PendingMutationsTable(this);
  late final $SyncMetadataTable syncMetadata = $SyncMetadataTable(this);
  @override
  Iterable<TableInfo<Table, Object?>> get allTables =>
      allSchemaEntities.whereType<TableInfo<Table, Object?>>();
  @override
  List<DatabaseSchemaEntity> get allSchemaEntities =>
      [localStoreProducts, localOrdersToday, pendingMutations, syncMetadata];
}

typedef $$LocalStoreProductsTableCreateCompanionBuilder
    = LocalStoreProductsCompanion Function({
  required String id,
  required String storeId,
  Value<String?> masterProductId,
  required String categoryId,
  Value<String?> categoryNameEn,
  Value<String?> categoryNameKn,
  required String nameEn,
  Value<String?> nameKn,
  Value<String?> brand,
  Value<String?> packSizeLabel,
  Value<String?> imageUrl,
  required int pricePaise,
  required int mrpPaise,
  Value<String> unitType,
  Value<String> weightStepsJson,
  Value<bool> inStock,
  Value<bool> isFeatured,
  Value<String> reviewStatus,
  required DateTime updatedAt,
  Value<bool> hasPendingMutation,
  Value<int> rowid,
});
typedef $$LocalStoreProductsTableUpdateCompanionBuilder
    = LocalStoreProductsCompanion Function({
  Value<String> id,
  Value<String> storeId,
  Value<String?> masterProductId,
  Value<String> categoryId,
  Value<String?> categoryNameEn,
  Value<String?> categoryNameKn,
  Value<String> nameEn,
  Value<String?> nameKn,
  Value<String?> brand,
  Value<String?> packSizeLabel,
  Value<String?> imageUrl,
  Value<int> pricePaise,
  Value<int> mrpPaise,
  Value<String> unitType,
  Value<String> weightStepsJson,
  Value<bool> inStock,
  Value<bool> isFeatured,
  Value<String> reviewStatus,
  Value<DateTime> updatedAt,
  Value<bool> hasPendingMutation,
  Value<int> rowid,
});

class $$LocalStoreProductsTableFilterComposer
    extends Composer<_$OwnerDatabase, $LocalStoreProductsTable> {
  $$LocalStoreProductsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
      column: $table.id, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get storeId => $composableBuilder(
      column: $table.storeId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get masterProductId => $composableBuilder(
      column: $table.masterProductId,
      builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get categoryId => $composableBuilder(
      column: $table.categoryId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get categoryNameEn => $composableBuilder(
      column: $table.categoryNameEn,
      builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get categoryNameKn => $composableBuilder(
      column: $table.categoryNameKn,
      builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get nameEn => $composableBuilder(
      column: $table.nameEn, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get nameKn => $composableBuilder(
      column: $table.nameKn, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get brand => $composableBuilder(
      column: $table.brand, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get packSizeLabel => $composableBuilder(
      column: $table.packSizeLabel, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get imageUrl => $composableBuilder(
      column: $table.imageUrl, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get pricePaise => $composableBuilder(
      column: $table.pricePaise, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get mrpPaise => $composableBuilder(
      column: $table.mrpPaise, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get unitType => $composableBuilder(
      column: $table.unitType, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get weightStepsJson => $composableBuilder(
      column: $table.weightStepsJson,
      builder: (column) => ColumnFilters(column));

  ColumnFilters<bool> get inStock => $composableBuilder(
      column: $table.inStock, builder: (column) => ColumnFilters(column));

  ColumnFilters<bool> get isFeatured => $composableBuilder(
      column: $table.isFeatured, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get reviewStatus => $composableBuilder(
      column: $table.reviewStatus, builder: (column) => ColumnFilters(column));

  ColumnFilters<DateTime> get updatedAt => $composableBuilder(
      column: $table.updatedAt, builder: (column) => ColumnFilters(column));

  ColumnFilters<bool> get hasPendingMutation => $composableBuilder(
      column: $table.hasPendingMutation,
      builder: (column) => ColumnFilters(column));
}

class $$LocalStoreProductsTableOrderingComposer
    extends Composer<_$OwnerDatabase, $LocalStoreProductsTable> {
  $$LocalStoreProductsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
      column: $table.id, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get storeId => $composableBuilder(
      column: $table.storeId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get masterProductId => $composableBuilder(
      column: $table.masterProductId,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get categoryId => $composableBuilder(
      column: $table.categoryId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get categoryNameEn => $composableBuilder(
      column: $table.categoryNameEn,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get categoryNameKn => $composableBuilder(
      column: $table.categoryNameKn,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get nameEn => $composableBuilder(
      column: $table.nameEn, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get nameKn => $composableBuilder(
      column: $table.nameKn, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get brand => $composableBuilder(
      column: $table.brand, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get packSizeLabel => $composableBuilder(
      column: $table.packSizeLabel,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get imageUrl => $composableBuilder(
      column: $table.imageUrl, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get pricePaise => $composableBuilder(
      column: $table.pricePaise, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get mrpPaise => $composableBuilder(
      column: $table.mrpPaise, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get unitType => $composableBuilder(
      column: $table.unitType, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get weightStepsJson => $composableBuilder(
      column: $table.weightStepsJson,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<bool> get inStock => $composableBuilder(
      column: $table.inStock, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<bool> get isFeatured => $composableBuilder(
      column: $table.isFeatured, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get reviewStatus => $composableBuilder(
      column: $table.reviewStatus,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<DateTime> get updatedAt => $composableBuilder(
      column: $table.updatedAt, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<bool> get hasPendingMutation => $composableBuilder(
      column: $table.hasPendingMutation,
      builder: (column) => ColumnOrderings(column));
}

class $$LocalStoreProductsTableAnnotationComposer
    extends Composer<_$OwnerDatabase, $LocalStoreProductsTable> {
  $$LocalStoreProductsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get storeId =>
      $composableBuilder(column: $table.storeId, builder: (column) => column);

  GeneratedColumn<String> get masterProductId => $composableBuilder(
      column: $table.masterProductId, builder: (column) => column);

  GeneratedColumn<String> get categoryId => $composableBuilder(
      column: $table.categoryId, builder: (column) => column);

  GeneratedColumn<String> get categoryNameEn => $composableBuilder(
      column: $table.categoryNameEn, builder: (column) => column);

  GeneratedColumn<String> get categoryNameKn => $composableBuilder(
      column: $table.categoryNameKn, builder: (column) => column);

  GeneratedColumn<String> get nameEn =>
      $composableBuilder(column: $table.nameEn, builder: (column) => column);

  GeneratedColumn<String> get nameKn =>
      $composableBuilder(column: $table.nameKn, builder: (column) => column);

  GeneratedColumn<String> get brand =>
      $composableBuilder(column: $table.brand, builder: (column) => column);

  GeneratedColumn<String> get packSizeLabel => $composableBuilder(
      column: $table.packSizeLabel, builder: (column) => column);

  GeneratedColumn<String> get imageUrl =>
      $composableBuilder(column: $table.imageUrl, builder: (column) => column);

  GeneratedColumn<int> get pricePaise => $composableBuilder(
      column: $table.pricePaise, builder: (column) => column);

  GeneratedColumn<int> get mrpPaise =>
      $composableBuilder(column: $table.mrpPaise, builder: (column) => column);

  GeneratedColumn<String> get unitType =>
      $composableBuilder(column: $table.unitType, builder: (column) => column);

  GeneratedColumn<String> get weightStepsJson => $composableBuilder(
      column: $table.weightStepsJson, builder: (column) => column);

  GeneratedColumn<bool> get inStock =>
      $composableBuilder(column: $table.inStock, builder: (column) => column);

  GeneratedColumn<bool> get isFeatured => $composableBuilder(
      column: $table.isFeatured, builder: (column) => column);

  GeneratedColumn<String> get reviewStatus => $composableBuilder(
      column: $table.reviewStatus, builder: (column) => column);

  GeneratedColumn<DateTime> get updatedAt =>
      $composableBuilder(column: $table.updatedAt, builder: (column) => column);

  GeneratedColumn<bool> get hasPendingMutation => $composableBuilder(
      column: $table.hasPendingMutation, builder: (column) => column);
}

class $$LocalStoreProductsTableTableManager extends RootTableManager<
    _$OwnerDatabase,
    $LocalStoreProductsTable,
    LocalStoreProductRow,
    $$LocalStoreProductsTableFilterComposer,
    $$LocalStoreProductsTableOrderingComposer,
    $$LocalStoreProductsTableAnnotationComposer,
    $$LocalStoreProductsTableCreateCompanionBuilder,
    $$LocalStoreProductsTableUpdateCompanionBuilder,
    (
      LocalStoreProductRow,
      BaseReferences<_$OwnerDatabase, $LocalStoreProductsTable,
          LocalStoreProductRow>
    ),
    LocalStoreProductRow,
    PrefetchHooks Function()> {
  $$LocalStoreProductsTableTableManager(
      _$OwnerDatabase db, $LocalStoreProductsTable table)
      : super(TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$LocalStoreProductsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$LocalStoreProductsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$LocalStoreProductsTableAnnotationComposer(
                  $db: db, $table: table),
          updateCompanionCallback: ({
            Value<String> id = const Value.absent(),
            Value<String> storeId = const Value.absent(),
            Value<String?> masterProductId = const Value.absent(),
            Value<String> categoryId = const Value.absent(),
            Value<String?> categoryNameEn = const Value.absent(),
            Value<String?> categoryNameKn = const Value.absent(),
            Value<String> nameEn = const Value.absent(),
            Value<String?> nameKn = const Value.absent(),
            Value<String?> brand = const Value.absent(),
            Value<String?> packSizeLabel = const Value.absent(),
            Value<String?> imageUrl = const Value.absent(),
            Value<int> pricePaise = const Value.absent(),
            Value<int> mrpPaise = const Value.absent(),
            Value<String> unitType = const Value.absent(),
            Value<String> weightStepsJson = const Value.absent(),
            Value<bool> inStock = const Value.absent(),
            Value<bool> isFeatured = const Value.absent(),
            Value<String> reviewStatus = const Value.absent(),
            Value<DateTime> updatedAt = const Value.absent(),
            Value<bool> hasPendingMutation = const Value.absent(),
            Value<int> rowid = const Value.absent(),
          }) =>
              LocalStoreProductsCompanion(
            id: id,
            storeId: storeId,
            masterProductId: masterProductId,
            categoryId: categoryId,
            categoryNameEn: categoryNameEn,
            categoryNameKn: categoryNameKn,
            nameEn: nameEn,
            nameKn: nameKn,
            brand: brand,
            packSizeLabel: packSizeLabel,
            imageUrl: imageUrl,
            pricePaise: pricePaise,
            mrpPaise: mrpPaise,
            unitType: unitType,
            weightStepsJson: weightStepsJson,
            inStock: inStock,
            isFeatured: isFeatured,
            reviewStatus: reviewStatus,
            updatedAt: updatedAt,
            hasPendingMutation: hasPendingMutation,
            rowid: rowid,
          ),
          createCompanionCallback: ({
            required String id,
            required String storeId,
            Value<String?> masterProductId = const Value.absent(),
            required String categoryId,
            Value<String?> categoryNameEn = const Value.absent(),
            Value<String?> categoryNameKn = const Value.absent(),
            required String nameEn,
            Value<String?> nameKn = const Value.absent(),
            Value<String?> brand = const Value.absent(),
            Value<String?> packSizeLabel = const Value.absent(),
            Value<String?> imageUrl = const Value.absent(),
            required int pricePaise,
            required int mrpPaise,
            Value<String> unitType = const Value.absent(),
            Value<String> weightStepsJson = const Value.absent(),
            Value<bool> inStock = const Value.absent(),
            Value<bool> isFeatured = const Value.absent(),
            Value<String> reviewStatus = const Value.absent(),
            required DateTime updatedAt,
            Value<bool> hasPendingMutation = const Value.absent(),
            Value<int> rowid = const Value.absent(),
          }) =>
              LocalStoreProductsCompanion.insert(
            id: id,
            storeId: storeId,
            masterProductId: masterProductId,
            categoryId: categoryId,
            categoryNameEn: categoryNameEn,
            categoryNameKn: categoryNameKn,
            nameEn: nameEn,
            nameKn: nameKn,
            brand: brand,
            packSizeLabel: packSizeLabel,
            imageUrl: imageUrl,
            pricePaise: pricePaise,
            mrpPaise: mrpPaise,
            unitType: unitType,
            weightStepsJson: weightStepsJson,
            inStock: inStock,
            isFeatured: isFeatured,
            reviewStatus: reviewStatus,
            updatedAt: updatedAt,
            hasPendingMutation: hasPendingMutation,
            rowid: rowid,
          ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable(table), BaseReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: null,
        ));
}

typedef $$LocalStoreProductsTableProcessedTableManager = ProcessedTableManager<
    _$OwnerDatabase,
    $LocalStoreProductsTable,
    LocalStoreProductRow,
    $$LocalStoreProductsTableFilterComposer,
    $$LocalStoreProductsTableOrderingComposer,
    $$LocalStoreProductsTableAnnotationComposer,
    $$LocalStoreProductsTableCreateCompanionBuilder,
    $$LocalStoreProductsTableUpdateCompanionBuilder,
    (
      LocalStoreProductRow,
      BaseReferences<_$OwnerDatabase, $LocalStoreProductsTable,
          LocalStoreProductRow>
    ),
    LocalStoreProductRow,
    PrefetchHooks Function()>;
typedef $$LocalOrdersTodayTableCreateCompanionBuilder
    = LocalOrdersTodayCompanion Function({
  required String id,
  required String storeId,
  required String orderNumber,
  required String status,
  required String fulfillmentType,
  required String paymentMethod,
  required String paymentStatus,
  required int subtotalPaise,
  required int deliveryFeePaise,
  required int totalPaise,
  required int itemCount,
  Value<String?> customerName,
  Value<String?> customerPhoneMasked,
  Value<String?> pickupCode,
  Value<int?> estimatedReadyMinutes,
  Value<String?> customerNote,
  Value<String?> addressSnapshotJson,
  Value<String> itemsJson,
  required DateTime placedAt,
  Value<DateTime?> acceptedAt,
  Value<DateTime?> completedAt,
  required DateTime updatedAt,
  Value<int> rowid,
});
typedef $$LocalOrdersTodayTableUpdateCompanionBuilder
    = LocalOrdersTodayCompanion Function({
  Value<String> id,
  Value<String> storeId,
  Value<String> orderNumber,
  Value<String> status,
  Value<String> fulfillmentType,
  Value<String> paymentMethod,
  Value<String> paymentStatus,
  Value<int> subtotalPaise,
  Value<int> deliveryFeePaise,
  Value<int> totalPaise,
  Value<int> itemCount,
  Value<String?> customerName,
  Value<String?> customerPhoneMasked,
  Value<String?> pickupCode,
  Value<int?> estimatedReadyMinutes,
  Value<String?> customerNote,
  Value<String?> addressSnapshotJson,
  Value<String> itemsJson,
  Value<DateTime> placedAt,
  Value<DateTime?> acceptedAt,
  Value<DateTime?> completedAt,
  Value<DateTime> updatedAt,
  Value<int> rowid,
});

class $$LocalOrdersTodayTableFilterComposer
    extends Composer<_$OwnerDatabase, $LocalOrdersTodayTable> {
  $$LocalOrdersTodayTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
      column: $table.id, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get storeId => $composableBuilder(
      column: $table.storeId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get orderNumber => $composableBuilder(
      column: $table.orderNumber, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get status => $composableBuilder(
      column: $table.status, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get fulfillmentType => $composableBuilder(
      column: $table.fulfillmentType,
      builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get paymentMethod => $composableBuilder(
      column: $table.paymentMethod, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get paymentStatus => $composableBuilder(
      column: $table.paymentStatus, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get subtotalPaise => $composableBuilder(
      column: $table.subtotalPaise, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get deliveryFeePaise => $composableBuilder(
      column: $table.deliveryFeePaise,
      builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get totalPaise => $composableBuilder(
      column: $table.totalPaise, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get itemCount => $composableBuilder(
      column: $table.itemCount, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get customerName => $composableBuilder(
      column: $table.customerName, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get customerPhoneMasked => $composableBuilder(
      column: $table.customerPhoneMasked,
      builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get pickupCode => $composableBuilder(
      column: $table.pickupCode, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get estimatedReadyMinutes => $composableBuilder(
      column: $table.estimatedReadyMinutes,
      builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get customerNote => $composableBuilder(
      column: $table.customerNote, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get addressSnapshotJson => $composableBuilder(
      column: $table.addressSnapshotJson,
      builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get itemsJson => $composableBuilder(
      column: $table.itemsJson, builder: (column) => ColumnFilters(column));

  ColumnFilters<DateTime> get placedAt => $composableBuilder(
      column: $table.placedAt, builder: (column) => ColumnFilters(column));

  ColumnFilters<DateTime> get acceptedAt => $composableBuilder(
      column: $table.acceptedAt, builder: (column) => ColumnFilters(column));

  ColumnFilters<DateTime> get completedAt => $composableBuilder(
      column: $table.completedAt, builder: (column) => ColumnFilters(column));

  ColumnFilters<DateTime> get updatedAt => $composableBuilder(
      column: $table.updatedAt, builder: (column) => ColumnFilters(column));
}

class $$LocalOrdersTodayTableOrderingComposer
    extends Composer<_$OwnerDatabase, $LocalOrdersTodayTable> {
  $$LocalOrdersTodayTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
      column: $table.id, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get storeId => $composableBuilder(
      column: $table.storeId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get orderNumber => $composableBuilder(
      column: $table.orderNumber, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get status => $composableBuilder(
      column: $table.status, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get fulfillmentType => $composableBuilder(
      column: $table.fulfillmentType,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get paymentMethod => $composableBuilder(
      column: $table.paymentMethod,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get paymentStatus => $composableBuilder(
      column: $table.paymentStatus,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get subtotalPaise => $composableBuilder(
      column: $table.subtotalPaise,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get deliveryFeePaise => $composableBuilder(
      column: $table.deliveryFeePaise,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get totalPaise => $composableBuilder(
      column: $table.totalPaise, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get itemCount => $composableBuilder(
      column: $table.itemCount, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get customerName => $composableBuilder(
      column: $table.customerName,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get customerPhoneMasked => $composableBuilder(
      column: $table.customerPhoneMasked,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get pickupCode => $composableBuilder(
      column: $table.pickupCode, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get estimatedReadyMinutes => $composableBuilder(
      column: $table.estimatedReadyMinutes,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get customerNote => $composableBuilder(
      column: $table.customerNote,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get addressSnapshotJson => $composableBuilder(
      column: $table.addressSnapshotJson,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get itemsJson => $composableBuilder(
      column: $table.itemsJson, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<DateTime> get placedAt => $composableBuilder(
      column: $table.placedAt, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<DateTime> get acceptedAt => $composableBuilder(
      column: $table.acceptedAt, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<DateTime> get completedAt => $composableBuilder(
      column: $table.completedAt, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<DateTime> get updatedAt => $composableBuilder(
      column: $table.updatedAt, builder: (column) => ColumnOrderings(column));
}

class $$LocalOrdersTodayTableAnnotationComposer
    extends Composer<_$OwnerDatabase, $LocalOrdersTodayTable> {
  $$LocalOrdersTodayTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get storeId =>
      $composableBuilder(column: $table.storeId, builder: (column) => column);

  GeneratedColumn<String> get orderNumber => $composableBuilder(
      column: $table.orderNumber, builder: (column) => column);

  GeneratedColumn<String> get status =>
      $composableBuilder(column: $table.status, builder: (column) => column);

  GeneratedColumn<String> get fulfillmentType => $composableBuilder(
      column: $table.fulfillmentType, builder: (column) => column);

  GeneratedColumn<String> get paymentMethod => $composableBuilder(
      column: $table.paymentMethod, builder: (column) => column);

  GeneratedColumn<String> get paymentStatus => $composableBuilder(
      column: $table.paymentStatus, builder: (column) => column);

  GeneratedColumn<int> get subtotalPaise => $composableBuilder(
      column: $table.subtotalPaise, builder: (column) => column);

  GeneratedColumn<int> get deliveryFeePaise => $composableBuilder(
      column: $table.deliveryFeePaise, builder: (column) => column);

  GeneratedColumn<int> get totalPaise => $composableBuilder(
      column: $table.totalPaise, builder: (column) => column);

  GeneratedColumn<int> get itemCount =>
      $composableBuilder(column: $table.itemCount, builder: (column) => column);

  GeneratedColumn<String> get customerName => $composableBuilder(
      column: $table.customerName, builder: (column) => column);

  GeneratedColumn<String> get customerPhoneMasked => $composableBuilder(
      column: $table.customerPhoneMasked, builder: (column) => column);

  GeneratedColumn<String> get pickupCode => $composableBuilder(
      column: $table.pickupCode, builder: (column) => column);

  GeneratedColumn<int> get estimatedReadyMinutes => $composableBuilder(
      column: $table.estimatedReadyMinutes, builder: (column) => column);

  GeneratedColumn<String> get customerNote => $composableBuilder(
      column: $table.customerNote, builder: (column) => column);

  GeneratedColumn<String> get addressSnapshotJson => $composableBuilder(
      column: $table.addressSnapshotJson, builder: (column) => column);

  GeneratedColumn<String> get itemsJson =>
      $composableBuilder(column: $table.itemsJson, builder: (column) => column);

  GeneratedColumn<DateTime> get placedAt =>
      $composableBuilder(column: $table.placedAt, builder: (column) => column);

  GeneratedColumn<DateTime> get acceptedAt => $composableBuilder(
      column: $table.acceptedAt, builder: (column) => column);

  GeneratedColumn<DateTime> get completedAt => $composableBuilder(
      column: $table.completedAt, builder: (column) => column);

  GeneratedColumn<DateTime> get updatedAt =>
      $composableBuilder(column: $table.updatedAt, builder: (column) => column);
}

class $$LocalOrdersTodayTableTableManager extends RootTableManager<
    _$OwnerDatabase,
    $LocalOrdersTodayTable,
    LocalOrderTodayRow,
    $$LocalOrdersTodayTableFilterComposer,
    $$LocalOrdersTodayTableOrderingComposer,
    $$LocalOrdersTodayTableAnnotationComposer,
    $$LocalOrdersTodayTableCreateCompanionBuilder,
    $$LocalOrdersTodayTableUpdateCompanionBuilder,
    (
      LocalOrderTodayRow,
      BaseReferences<_$OwnerDatabase, $LocalOrdersTodayTable,
          LocalOrderTodayRow>
    ),
    LocalOrderTodayRow,
    PrefetchHooks Function()> {
  $$LocalOrdersTodayTableTableManager(
      _$OwnerDatabase db, $LocalOrdersTodayTable table)
      : super(TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$LocalOrdersTodayTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$LocalOrdersTodayTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$LocalOrdersTodayTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback: ({
            Value<String> id = const Value.absent(),
            Value<String> storeId = const Value.absent(),
            Value<String> orderNumber = const Value.absent(),
            Value<String> status = const Value.absent(),
            Value<String> fulfillmentType = const Value.absent(),
            Value<String> paymentMethod = const Value.absent(),
            Value<String> paymentStatus = const Value.absent(),
            Value<int> subtotalPaise = const Value.absent(),
            Value<int> deliveryFeePaise = const Value.absent(),
            Value<int> totalPaise = const Value.absent(),
            Value<int> itemCount = const Value.absent(),
            Value<String?> customerName = const Value.absent(),
            Value<String?> customerPhoneMasked = const Value.absent(),
            Value<String?> pickupCode = const Value.absent(),
            Value<int?> estimatedReadyMinutes = const Value.absent(),
            Value<String?> customerNote = const Value.absent(),
            Value<String?> addressSnapshotJson = const Value.absent(),
            Value<String> itemsJson = const Value.absent(),
            Value<DateTime> placedAt = const Value.absent(),
            Value<DateTime?> acceptedAt = const Value.absent(),
            Value<DateTime?> completedAt = const Value.absent(),
            Value<DateTime> updatedAt = const Value.absent(),
            Value<int> rowid = const Value.absent(),
          }) =>
              LocalOrdersTodayCompanion(
            id: id,
            storeId: storeId,
            orderNumber: orderNumber,
            status: status,
            fulfillmentType: fulfillmentType,
            paymentMethod: paymentMethod,
            paymentStatus: paymentStatus,
            subtotalPaise: subtotalPaise,
            deliveryFeePaise: deliveryFeePaise,
            totalPaise: totalPaise,
            itemCount: itemCount,
            customerName: customerName,
            customerPhoneMasked: customerPhoneMasked,
            pickupCode: pickupCode,
            estimatedReadyMinutes: estimatedReadyMinutes,
            customerNote: customerNote,
            addressSnapshotJson: addressSnapshotJson,
            itemsJson: itemsJson,
            placedAt: placedAt,
            acceptedAt: acceptedAt,
            completedAt: completedAt,
            updatedAt: updatedAt,
            rowid: rowid,
          ),
          createCompanionCallback: ({
            required String id,
            required String storeId,
            required String orderNumber,
            required String status,
            required String fulfillmentType,
            required String paymentMethod,
            required String paymentStatus,
            required int subtotalPaise,
            required int deliveryFeePaise,
            required int totalPaise,
            required int itemCount,
            Value<String?> customerName = const Value.absent(),
            Value<String?> customerPhoneMasked = const Value.absent(),
            Value<String?> pickupCode = const Value.absent(),
            Value<int?> estimatedReadyMinutes = const Value.absent(),
            Value<String?> customerNote = const Value.absent(),
            Value<String?> addressSnapshotJson = const Value.absent(),
            Value<String> itemsJson = const Value.absent(),
            required DateTime placedAt,
            Value<DateTime?> acceptedAt = const Value.absent(),
            Value<DateTime?> completedAt = const Value.absent(),
            required DateTime updatedAt,
            Value<int> rowid = const Value.absent(),
          }) =>
              LocalOrdersTodayCompanion.insert(
            id: id,
            storeId: storeId,
            orderNumber: orderNumber,
            status: status,
            fulfillmentType: fulfillmentType,
            paymentMethod: paymentMethod,
            paymentStatus: paymentStatus,
            subtotalPaise: subtotalPaise,
            deliveryFeePaise: deliveryFeePaise,
            totalPaise: totalPaise,
            itemCount: itemCount,
            customerName: customerName,
            customerPhoneMasked: customerPhoneMasked,
            pickupCode: pickupCode,
            estimatedReadyMinutes: estimatedReadyMinutes,
            customerNote: customerNote,
            addressSnapshotJson: addressSnapshotJson,
            itemsJson: itemsJson,
            placedAt: placedAt,
            acceptedAt: acceptedAt,
            completedAt: completedAt,
            updatedAt: updatedAt,
            rowid: rowid,
          ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable(table), BaseReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: null,
        ));
}

typedef $$LocalOrdersTodayTableProcessedTableManager = ProcessedTableManager<
    _$OwnerDatabase,
    $LocalOrdersTodayTable,
    LocalOrderTodayRow,
    $$LocalOrdersTodayTableFilterComposer,
    $$LocalOrdersTodayTableOrderingComposer,
    $$LocalOrdersTodayTableAnnotationComposer,
    $$LocalOrdersTodayTableCreateCompanionBuilder,
    $$LocalOrdersTodayTableUpdateCompanionBuilder,
    (
      LocalOrderTodayRow,
      BaseReferences<_$OwnerDatabase, $LocalOrdersTodayTable,
          LocalOrderTodayRow>
    ),
    LocalOrderTodayRow,
    PrefetchHooks Function()>;
typedef $$PendingMutationsTableCreateCompanionBuilder
    = PendingMutationsCompanion Function({
  Value<int> sequence,
  required String mutationId,
  required String storeId,
  required String entityType,
  required String entityId,
  required String mutationType,
  required String payloadJson,
  Value<String> status,
  Value<int> retryCount,
  Value<String?> lastError,
  required DateTime createdAt,
  Value<DateTime?> nextRetryAt,
});
typedef $$PendingMutationsTableUpdateCompanionBuilder
    = PendingMutationsCompanion Function({
  Value<int> sequence,
  Value<String> mutationId,
  Value<String> storeId,
  Value<String> entityType,
  Value<String> entityId,
  Value<String> mutationType,
  Value<String> payloadJson,
  Value<String> status,
  Value<int> retryCount,
  Value<String?> lastError,
  Value<DateTime> createdAt,
  Value<DateTime?> nextRetryAt,
});

class $$PendingMutationsTableFilterComposer
    extends Composer<_$OwnerDatabase, $PendingMutationsTable> {
  $$PendingMutationsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<int> get sequence => $composableBuilder(
      column: $table.sequence, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get mutationId => $composableBuilder(
      column: $table.mutationId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get storeId => $composableBuilder(
      column: $table.storeId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get entityType => $composableBuilder(
      column: $table.entityType, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get entityId => $composableBuilder(
      column: $table.entityId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get mutationType => $composableBuilder(
      column: $table.mutationType, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get payloadJson => $composableBuilder(
      column: $table.payloadJson, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get status => $composableBuilder(
      column: $table.status, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get retryCount => $composableBuilder(
      column: $table.retryCount, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get lastError => $composableBuilder(
      column: $table.lastError, builder: (column) => ColumnFilters(column));

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
      column: $table.createdAt, builder: (column) => ColumnFilters(column));

  ColumnFilters<DateTime> get nextRetryAt => $composableBuilder(
      column: $table.nextRetryAt, builder: (column) => ColumnFilters(column));
}

class $$PendingMutationsTableOrderingComposer
    extends Composer<_$OwnerDatabase, $PendingMutationsTable> {
  $$PendingMutationsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<int> get sequence => $composableBuilder(
      column: $table.sequence, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get mutationId => $composableBuilder(
      column: $table.mutationId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get storeId => $composableBuilder(
      column: $table.storeId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get entityType => $composableBuilder(
      column: $table.entityType, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get entityId => $composableBuilder(
      column: $table.entityId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get mutationType => $composableBuilder(
      column: $table.mutationType,
      builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get payloadJson => $composableBuilder(
      column: $table.payloadJson, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get status => $composableBuilder(
      column: $table.status, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get retryCount => $composableBuilder(
      column: $table.retryCount, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get lastError => $composableBuilder(
      column: $table.lastError, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
      column: $table.createdAt, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<DateTime> get nextRetryAt => $composableBuilder(
      column: $table.nextRetryAt, builder: (column) => ColumnOrderings(column));
}

class $$PendingMutationsTableAnnotationComposer
    extends Composer<_$OwnerDatabase, $PendingMutationsTable> {
  $$PendingMutationsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<int> get sequence =>
      $composableBuilder(column: $table.sequence, builder: (column) => column);

  GeneratedColumn<String> get mutationId => $composableBuilder(
      column: $table.mutationId, builder: (column) => column);

  GeneratedColumn<String> get storeId =>
      $composableBuilder(column: $table.storeId, builder: (column) => column);

  GeneratedColumn<String> get entityType => $composableBuilder(
      column: $table.entityType, builder: (column) => column);

  GeneratedColumn<String> get entityId =>
      $composableBuilder(column: $table.entityId, builder: (column) => column);

  GeneratedColumn<String> get mutationType => $composableBuilder(
      column: $table.mutationType, builder: (column) => column);

  GeneratedColumn<String> get payloadJson => $composableBuilder(
      column: $table.payloadJson, builder: (column) => column);

  GeneratedColumn<String> get status =>
      $composableBuilder(column: $table.status, builder: (column) => column);

  GeneratedColumn<int> get retryCount => $composableBuilder(
      column: $table.retryCount, builder: (column) => column);

  GeneratedColumn<String> get lastError =>
      $composableBuilder(column: $table.lastError, builder: (column) => column);

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);

  GeneratedColumn<DateTime> get nextRetryAt => $composableBuilder(
      column: $table.nextRetryAt, builder: (column) => column);
}

class $$PendingMutationsTableTableManager extends RootTableManager<
    _$OwnerDatabase,
    $PendingMutationsTable,
    PendingMutationRow,
    $$PendingMutationsTableFilterComposer,
    $$PendingMutationsTableOrderingComposer,
    $$PendingMutationsTableAnnotationComposer,
    $$PendingMutationsTableCreateCompanionBuilder,
    $$PendingMutationsTableUpdateCompanionBuilder,
    (
      PendingMutationRow,
      BaseReferences<_$OwnerDatabase, $PendingMutationsTable,
          PendingMutationRow>
    ),
    PendingMutationRow,
    PrefetchHooks Function()> {
  $$PendingMutationsTableTableManager(
      _$OwnerDatabase db, $PendingMutationsTable table)
      : super(TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$PendingMutationsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$PendingMutationsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$PendingMutationsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback: ({
            Value<int> sequence = const Value.absent(),
            Value<String> mutationId = const Value.absent(),
            Value<String> storeId = const Value.absent(),
            Value<String> entityType = const Value.absent(),
            Value<String> entityId = const Value.absent(),
            Value<String> mutationType = const Value.absent(),
            Value<String> payloadJson = const Value.absent(),
            Value<String> status = const Value.absent(),
            Value<int> retryCount = const Value.absent(),
            Value<String?> lastError = const Value.absent(),
            Value<DateTime> createdAt = const Value.absent(),
            Value<DateTime?> nextRetryAt = const Value.absent(),
          }) =>
              PendingMutationsCompanion(
            sequence: sequence,
            mutationId: mutationId,
            storeId: storeId,
            entityType: entityType,
            entityId: entityId,
            mutationType: mutationType,
            payloadJson: payloadJson,
            status: status,
            retryCount: retryCount,
            lastError: lastError,
            createdAt: createdAt,
            nextRetryAt: nextRetryAt,
          ),
          createCompanionCallback: ({
            Value<int> sequence = const Value.absent(),
            required String mutationId,
            required String storeId,
            required String entityType,
            required String entityId,
            required String mutationType,
            required String payloadJson,
            Value<String> status = const Value.absent(),
            Value<int> retryCount = const Value.absent(),
            Value<String?> lastError = const Value.absent(),
            required DateTime createdAt,
            Value<DateTime?> nextRetryAt = const Value.absent(),
          }) =>
              PendingMutationsCompanion.insert(
            sequence: sequence,
            mutationId: mutationId,
            storeId: storeId,
            entityType: entityType,
            entityId: entityId,
            mutationType: mutationType,
            payloadJson: payloadJson,
            status: status,
            retryCount: retryCount,
            lastError: lastError,
            createdAt: createdAt,
            nextRetryAt: nextRetryAt,
          ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable(table), BaseReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: null,
        ));
}

typedef $$PendingMutationsTableProcessedTableManager = ProcessedTableManager<
    _$OwnerDatabase,
    $PendingMutationsTable,
    PendingMutationRow,
    $$PendingMutationsTableFilterComposer,
    $$PendingMutationsTableOrderingComposer,
    $$PendingMutationsTableAnnotationComposer,
    $$PendingMutationsTableCreateCompanionBuilder,
    $$PendingMutationsTableUpdateCompanionBuilder,
    (
      PendingMutationRow,
      BaseReferences<_$OwnerDatabase, $PendingMutationsTable,
          PendingMutationRow>
    ),
    PendingMutationRow,
    PrefetchHooks Function()>;
typedef $$SyncMetadataTableCreateCompanionBuilder = SyncMetadataCompanion
    Function({
  required String key,
  required String value,
  required DateTime updatedAt,
  Value<int> rowid,
});
typedef $$SyncMetadataTableUpdateCompanionBuilder = SyncMetadataCompanion
    Function({
  Value<String> key,
  Value<String> value,
  Value<DateTime> updatedAt,
  Value<int> rowid,
});

class $$SyncMetadataTableFilterComposer
    extends Composer<_$OwnerDatabase, $SyncMetadataTable> {
  $$SyncMetadataTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get key => $composableBuilder(
      column: $table.key, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get value => $composableBuilder(
      column: $table.value, builder: (column) => ColumnFilters(column));

  ColumnFilters<DateTime> get updatedAt => $composableBuilder(
      column: $table.updatedAt, builder: (column) => ColumnFilters(column));
}

class $$SyncMetadataTableOrderingComposer
    extends Composer<_$OwnerDatabase, $SyncMetadataTable> {
  $$SyncMetadataTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get key => $composableBuilder(
      column: $table.key, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get value => $composableBuilder(
      column: $table.value, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<DateTime> get updatedAt => $composableBuilder(
      column: $table.updatedAt, builder: (column) => ColumnOrderings(column));
}

class $$SyncMetadataTableAnnotationComposer
    extends Composer<_$OwnerDatabase, $SyncMetadataTable> {
  $$SyncMetadataTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get key =>
      $composableBuilder(column: $table.key, builder: (column) => column);

  GeneratedColumn<String> get value =>
      $composableBuilder(column: $table.value, builder: (column) => column);

  GeneratedColumn<DateTime> get updatedAt =>
      $composableBuilder(column: $table.updatedAt, builder: (column) => column);
}

class $$SyncMetadataTableTableManager extends RootTableManager<
    _$OwnerDatabase,
    $SyncMetadataTable,
    SyncMetadataRow,
    $$SyncMetadataTableFilterComposer,
    $$SyncMetadataTableOrderingComposer,
    $$SyncMetadataTableAnnotationComposer,
    $$SyncMetadataTableCreateCompanionBuilder,
    $$SyncMetadataTableUpdateCompanionBuilder,
    (
      SyncMetadataRow,
      BaseReferences<_$OwnerDatabase, $SyncMetadataTable, SyncMetadataRow>
    ),
    SyncMetadataRow,
    PrefetchHooks Function()> {
  $$SyncMetadataTableTableManager(_$OwnerDatabase db, $SyncMetadataTable table)
      : super(TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$SyncMetadataTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$SyncMetadataTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$SyncMetadataTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback: ({
            Value<String> key = const Value.absent(),
            Value<String> value = const Value.absent(),
            Value<DateTime> updatedAt = const Value.absent(),
            Value<int> rowid = const Value.absent(),
          }) =>
              SyncMetadataCompanion(
            key: key,
            value: value,
            updatedAt: updatedAt,
            rowid: rowid,
          ),
          createCompanionCallback: ({
            required String key,
            required String value,
            required DateTime updatedAt,
            Value<int> rowid = const Value.absent(),
          }) =>
              SyncMetadataCompanion.insert(
            key: key,
            value: value,
            updatedAt: updatedAt,
            rowid: rowid,
          ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable(table), BaseReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: null,
        ));
}

typedef $$SyncMetadataTableProcessedTableManager = ProcessedTableManager<
    _$OwnerDatabase,
    $SyncMetadataTable,
    SyncMetadataRow,
    $$SyncMetadataTableFilterComposer,
    $$SyncMetadataTableOrderingComposer,
    $$SyncMetadataTableAnnotationComposer,
    $$SyncMetadataTableCreateCompanionBuilder,
    $$SyncMetadataTableUpdateCompanionBuilder,
    (
      SyncMetadataRow,
      BaseReferences<_$OwnerDatabase, $SyncMetadataTable, SyncMetadataRow>
    ),
    SyncMetadataRow,
    PrefetchHooks Function()>;

class $OwnerDatabaseManager {
  final _$OwnerDatabase _db;
  $OwnerDatabaseManager(this._db);
  $$LocalStoreProductsTableTableManager get localStoreProducts =>
      $$LocalStoreProductsTableTableManager(_db, _db.localStoreProducts);
  $$LocalOrdersTodayTableTableManager get localOrdersToday =>
      $$LocalOrdersTodayTableTableManager(_db, _db.localOrdersToday);
  $$PendingMutationsTableTableManager get pendingMutations =>
      $$PendingMutationsTableTableManager(_db, _db.pendingMutations);
  $$SyncMetadataTableTableManager get syncMetadata =>
      $$SyncMetadataTableTableManager(_db, _db.syncMetadata);
}
