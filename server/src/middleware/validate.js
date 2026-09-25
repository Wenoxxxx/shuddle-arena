export const validate = schema => (req, _res, next) => { req.input = schema.parse(req.body); next(); };
