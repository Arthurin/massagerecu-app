import { sendMail } from "@/lib/email/mailer";

export type SendCustomEmailParams = {
  amount: string;
  giftId: string;
  pdfBytes: Uint8Array | Buffer;
  recipientName: string;
};

export async function sendCustomEmail(
  customerEmail: string,
  paymentInfos: SendCustomEmailParams,
) {
  console.log(`Envoi d’un mail au client avec sa carte cadeau en pièce jointe`);
  const filename = `Carte cadeau n°${paymentInfos.giftId}_${paymentInfos.recipientName}.pdf`;

  await sendMail({
    to: customerEmail,
    subject: "Voici votre carte cadeau",
    text: `Bonjour,

Votre paiement de ${paymentInfos.amount} a bien été reçu.
Veuillez trouver votre carte cadeau en pièce jointe.

Conseils pour l’offrir :

1) Pour une présentation soignée
- Imprimez la carte en couleur sur un papier de qualité.
- Pliez-la en accordéon (deux plis).
- Glissez-la dans une enveloppe pour l'offrir.

2) Option digitale
- Transmettez directement le PDF par email.
- Le numéro de carte cadeau suffit lors du rendez-vous.

Merci pour votre achat et à très bientôt.

Massage Reçu`,
    html: `
<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:0;background:#f6f2eb;font-family:Arial,Helvetica,sans-serif;color:#2b2521;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6f2eb;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#ffffff;border:1px solid #eadfce;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:24px 24px 16px 24px;background:#f8f1e6;border-bottom:1px solid #eadfce;">
                <h1 style="margin:0;font-size:24px;line-height:1.2;font-weight:600;color:#20293c;">Votre carte cadeau est prête.</h1>
                <p style="margin:10px 0 0 0;font-size:16px;line-height:1.5;color:#4a403a;">
                  Votre paiement de <strong>${paymentInfos.amount}</strong> a bien été reçu.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 24px 8px 24px;">
                <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#4a403a;">
                  Veuillez trouver votre carte cadeau en pièce jointe. Voici quelques conseils pour l'offrir :
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e8dcc8;border-radius:10px;background:#fcf8f2;">
                  <tr>
                    <td style="padding:14px 16px;">
                      <p style="margin:0 0 10px 0;font-size:16px;line-height:1.4;font-weight:600;color:#20293c;">Pour une présentation soignée</p>
                      <ol style="margin:0;padding:0 0 0 18px;font-size:15px;line-height:1.6;color:#3d342f;">
                        <li style="margin:0 0 6px 0;">Imprimez la carte en couleur sur un papier de qualité.</li>
                        <li style="margin:0 0 6px 0;">Pliez-la en accordéon (deux plis).</li>
                        <li style="margin:0;">Glissez-la dans une enveloppe et le tour est joué.</li>
                      </ol>
                    </td>
                  </tr>
                </table>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:12px;border:1px solid #e8dcc8;border-radius:10px;background:#fcf8f2;">
                  <tr>
                    <td style="padding:14px 16px;">
                      <p style="margin:0 0 10px 0;font-size:16px;line-height:1.4;font-weight:600;color:#20293c;">Option digitale</p>
                      <ul style="margin:0;padding:0 0 0 18px;font-size:15px;line-height:1.6;color:#3d342f;">
                        <li style="margin:0 0 6px 0;">Transmettez directement le PDF par email.</li>
                        <li style="margin:0;">Le numéro de carte cadeau suffit lors du rendez-vous.</li>
                      </ul>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px 24px 24px;">
                <p style="margin:0;font-size:15px;line-height:1.6;color:#4a403a;">Merci pour votre achat et à très bientôt.</p>
                <p style="margin:8px 0 0 0;font-size:15px;line-height:1.6;color:#20293c;"><strong>Massage Reçu</strong></p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
`,
    attachments: [
      {
        filename,
        content: Buffer.from(paymentInfos.pdfBytes),
        contentType: "application/pdf",
      },
    ],
  });
}
