// Where students send money. ONE place for every account detail shown on the site
// (Payment page + live-test payment form). Prices are NOT here: they come from the server
// (plan_pricing / get_plan_offer), so a client can never decide what it pays.
//
// Check that the QR images in src/assets match these accounts.
import esewaQr from '../assets/esewaqr.jpg'
import bankQr from '../assets/Bankqr.jpg'

export const PAY_METHODS = [
  {
    id: 'esewa',
    label: 'eSewa',
    qr: esewaQr,
    qrFileName: 'HighCareMentor-eSewa-QR.jpg',
    details: [
      { label: 'Account name', value: 'Anjal Kumal', copy: true },
      { label: 'eSewa ID / mobile', value: '9801998209', copy: true },
    ],
  },
  {
    id: 'bank',
    label: 'Bank transfer',
    qr: bankQr,
    qrFileName: 'HighCareMentor-Bank-QR.jpg',
    details: [
      { label: 'Bank name', value: 'Machhapuchchhre Bank Limited', copy: false },
      { label: 'Account name', value: 'Anjal Kumal', copy: true },
      { label: 'Account number', value: '0170984799000017', copy: true },
      { label: 'Branch', value: 'Bagar, Pokhara', copy: false },
    ],
  },
]
