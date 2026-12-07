// express-validator chains. Messages are i18n keys (translated when the form is re-rendered).
const { body } = require('express-validator');
const { parseDate, parseDateTime } = require('../utils/dates');
const { ROLES } = require('../config/permissions');
const required = (f) => body(f).trim().notEmpty().withMessage('v.required');
const mobile = (f, req = false) => (req ? body(f).trim().matches(/^[0-9]{10}$/).withMessage('v.mobile') : body(f).trim().optional({ checkFalsy: true }).matches(/^[0-9]{10}$/).withMessage('v.mobile'));
const mongoId = (f) => body(f).isMongoId().withMessage('v.required');
const dt = (f) => body(f).custom((v) => !!parseDateTime(v)).withMessage('v.date');
const dateOnly = (f) => body(f).custom((v) => !!parseDate(v)).withMessage('v.date');
const posInt = (f) => body(f).isInt({ min: 1 }).withMessage('v.int_positive');
const posNum = (f) => body(f).isFloat({ gt: 0 }).withMessage('v.number_positive');
const optNum = (f) => body(f).optional({ checkFalsy: true }).isFloat({ min: 0 }).withMessage('v.number_min0');
const num0 = (f) => body(f).optional({ checkFalsy: true }).isFloat({ min: 0 }).withMessage('v.number_min0');

module.exports = {
  login: [required('username'), body('password').notEmpty().withMessage('v.required')],
  password: [body('current').notEmpty().withMessage('v.required'), body('password').isLength({ min: 8 }).withMessage('v.password_len').matches(/[A-Za-z]/).withMessage('v.password_letters').matches(/[0-9]/).withMessage('v.password_letters'),
    body('confirm').custom((v, { req }) => v === req.body.password).withMessage('v.password_match')],
  farmer: [required('name').isLength({ max: 100 }).withMessage('v.too_long'), mobile('mobile', true), mobile('altMobile'), required('village'), body('address').optional().isLength({ max: 400 }).withMessage('v.too_long')],
  season: [required('name'), dateOnly('startDate'), dateOnly('endDate'),
    body('endDate').custom((v, { req }) => { const a = parseDate(req.body.startDate); const b = parseDate(v); return !a || !b || b > a; }).withMessage('v.end_after_start'),
    num0('storagePerBag'), num0('handlingPerBag'), num0('loadingPerBag')],
  arrival: [mongoId('farmer'), mongoId('season'), dt('arrivedAt'), required('vehicleNo'), posInt('bags'), body('grossWeight').isFloat({ gt: 0 }).withMessage('v.number_positive'), num0('tareWeight'),
    body('tareWeight').custom((v, { req }) => !v || Number(v) < Number(req.body.grossWeight)).withMessage('v.tare_less'), mobile('driverMobile')],
  deposit: [mongoId('farmer'), mongoId('season'), mongoId('chamber'), mongoId('stack'), posInt('bags'), dt('depositedAt'), num0('weight'), num0('rentPerBag')],
  stacksBulk: [body('rows').isInt({ min: 1, max: 26 }).withMessage('v.int_positive'), body('perRow').isInt({ min: 1, max: 40 }).withMessage('v.int_positive'), posInt('capacityBags'), body('startRow').optional({ checkFalsy: true }).matches(/^[A-Za-z]$/).withMessage('v.invalid')],
  withdrawal: [mongoId('farmer'), mongoId('season'), mongoId('chamber'), mongoId('stack'), posInt('bags'), dt('withdrawnAt'), required('receiverName'), mobile('receiverMobile')],
  payment: [mongoId('farmer'), mongoId('season'), posNum('amount'), required('method'), dt('paidAt')],
  adjustment: [mongoId('farmer'), mongoId('season'), posNum('amount'), body('direction').isIn(['charge', 'discount']).withMessage('v.required'), required('note')],
  expense: [required('category'), posNum('amount'), dateOnly('date'), required('method'), required('description')],
  chamber: [required('name'), posInt('capacityBags'), body('minTemp').optional({ checkFalsy: true }).isFloat().withMessage('v.number'), body('maxTemp').optional({ checkFalsy: true }).isFloat().withMessage('v.number')],
  stack: [mongoId('chamber'), required('name'), posInt('capacityBags')],
  temperature: [mongoId('chamber'), body('temperature').isFloat({ min: -30, max: 60 }).withMessage('v.number'), dt('recordedAt')],
  maintenance: [required('category'), required('description'), dateOnly('date'), num0('cost'), body('status').isIn(['pending', 'in_progress', 'done']).withMessage('v.required')],
  staffNew: [required('name'), body('username').trim().toLowerCase().matches(/^[a-z0-9._-]{3,40}$/).withMessage('v.username'), body('role').isIn(ROLES).withMessage('v.required'),
    body('password').isLength({ min: 8 }).withMessage('v.password_len').matches(/[A-Za-z]/).withMessage('v.password_letters').matches(/[0-9]/).withMessage('v.password_letters')],
  staffEdit: [required('name'), body('role').isIn(ROLES).withMessage('v.required')],
  settings: [required('name'), body('totalCapacityBags').optional({ checkFalsy: true }).isInt({ min: 0 }).withMessage('v.int_positive'), body('tempMin').isFloat().withMessage('v.number'), body('tempMax').isFloat().withMessage('v.number'),
    body('dueThreshold').optional({ checkFalsy: true }).isFloat({ min: 0 }).withMessage('v.number_min0'), body('backupKeep').optional({ checkFalsy: true }).isInt({ min: 1, max: 100 }).withMessage('v.int_positive')],
  reason: [required('reason')]
};
