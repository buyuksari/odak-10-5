export const contactEmail = 'odak3550@gmail.com';
// Canlı HTTPS ortamında iletişim formu POST /api/contact üzerinden gönderilir.
export const contactFormMode = 'preview';

if (typeof document !== 'undefined' && contactEmail) {
  for (const address of document.querySelectorAll('[data-contact-address]')) {
    const link = document.createElement('a');
    link.href = 'mailto:' + contactEmail;
    link.textContent = contactEmail;
    address.replaceChildren(link);
    address.hidden = false;
  }
}
