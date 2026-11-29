/** Also accept the field name used by existing clients. Each uploader limits files to one. */
export function singleUpload(upload, legacyField) {
  return [
    upload.fields([{ name: 'file', maxCount: 1 }, { name: legacyField, maxCount: 1 }]),
    (req, _res, next) => {
      req.file = req.files?.file?.[0] ?? req.files?.[legacyField]?.[0];
      next();
    },
  ];
}
