// Where students send money. Used by the Payment page and the live-test payment form.
import Bankqr from "../assets/Bankqr.jpg";
import Esewaqr from "../assets/esewaqr.jpg";

export const PAY_METHODS = [
  {
    id: "esewa",
    label: "eSewa",
    qr: Esewaqr,
    details: [
      { label: "Name", value: "Anjal Kumal" },
      { label: "Number", value: "9801998209" },
    ],
  },
  {
    id: "bank",
    label: "Bank Transfer",
    qr: Bankqr,
    details: [
      { label: "Bank", value: "Machhapuchhre Bank" },
      { label: "Name", value: "Anjal Kumal" },
      { label: "Account No.", value: "0170984799000017" },
      { label: "Branch", value: "Pokhara" },
    ],
  },
];
