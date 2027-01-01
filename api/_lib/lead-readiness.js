// Decides whether an enquiry is ready for a personal call, using only what the visitor stated.
const NOT_BUYING = new Set(['rental', 'listing_intake']);
const text = value => String(value ?? '').trim();

const CHECKS = [
  ['budget', lead => /\d/.test(text(lead.budget))],
  ['cash or mortgage', lead => /cash|mortgage/i.test(text(lead.payment_method))],
  ['buying date', lead => text(lead.purchase_timeline) !== ''],
  ['agreement to a call', lead => /call|phone/i.test(text(lead.preferred_contact_method))]
];
const buyingWithin30Days = lead => /immediate|30 days|within 1 month|as soon as/i.test(text(lead.purchase_timeline));

/** Qualified: budget, cash or mortgage, and a call are all confirmed, with a buying date within 30 days. */
export function leadReadiness(lead) {
  const buyer = !NOT_BUYING.has(text(lead.page_type));
  const missing = buyer ? CHECKS.filter(([, known]) => !known(lead)).map(([label]) => label) : [];
  return { buyer, missing, qualified: buyer && missing.length === 0 && buyingWithin30Days(lead) };
}
