import PDFDocument from "pdfkit";

interface InvoiceData {
    invoiceId: string;
    patientName: string;
    patientEmail: string;
    doctorName: string;
    appointmentDate: string;
    amount: number;
    transactionId: string;
    paymentDate: string;
}

export const generateInvoicePdf = async (data: InvoiceData): Promise<Buffer> => {
    return new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({
                size: "A4",
                margin: 50,
            });

            const chunks: Buffer[] = [];

            doc.on("data", (chunk) => {
                chunks.push(chunk);
            });

            doc.on("end", () => {
                resolve(Buffer.concat(chunks));
            });

            doc.on("error", (error) => {
                reject(error);
            });

            // Brand header
            doc.fillColor("#065f46").fontSize(22).font("Helvetica-Bold").text("Healora", {
                align: "center",
            });
            doc.fillColor("#475569").fontSize(10).font("Helvetica").text("Payment Receipt", {
                align: "center",
            });

            doc.moveDown(1);
            doc.strokeColor("#d1fae5").moveTo(50, doc.y).lineTo(545, doc.y).stroke();
            doc.moveDown(1);

            // Receipt info
            doc.fillColor("#065f46").fontSize(11).font("Helvetica-Bold").text("Receipt Information");
            doc.fillColor("#0f172a").fontSize(10).font("Helvetica")
                .text(`Invoice ID: ${data.invoiceId}`)
                .text(`Transaction ID: ${data.transactionId}`)
                .text(`Payment Date: ${new Date(data.paymentDate).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}`);

            doc.moveDown(0.8);

            // Patient & doctor
            doc.fillColor("#065f46").fontSize(11).font("Helvetica-Bold").text("Consultation Details");
            doc.fillColor("#0f172a").fontSize(10).font("Helvetica")
                .text(`Patient: ${data.patientName} (${data.patientEmail})`)
                .text(`Doctor: ${data.doctorName}`)
                .text(`Appointment Date: ${new Date(data.appointmentDate).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}`);

            doc.moveDown(1);
            doc.strokeColor("#e2e8f0").moveTo(50, doc.y).lineTo(545, doc.y).stroke();
            doc.moveDown(1);

            // Payment summary
            const col1X = 50;
            const col2X = 450;

            doc.fillColor("#065f46").fontSize(11).font("Helvetica-Bold").text("Payment Summary", col1X, doc.y);
            doc.moveDown(0.6);

            const rowY = doc.y;
            doc.fillColor("#0f172a").fontSize(10).font("Helvetica");
            doc.text("Consultation Fee", col1X, rowY);
            doc.text(`${data.amount.toFixed(2)} BDT`, col2X, rowY, { align: "right" });

            doc.moveDown(0.8);
            const totalY = doc.y;
            doc.fillColor("#065f46").fontSize(11).font("Helvetica-Bold");
            doc.text("Total Paid", col1X, totalY);
            doc.text(`${data.amount.toFixed(2)} BDT`, col2X, totalY, { align: "right" });

            doc.moveDown(1.5);
            doc.strokeColor("#e2e8f0").moveTo(50, doc.y).lineTo(545, doc.y).stroke();
            doc.moveDown(1);

            doc.fillColor("#64748b").fontSize(9).font("Helvetica").text(
                "Healora Smart Healthcare · Processed securely via Stripe",
                { align: "center" },
            );

            doc.end();
        } catch (error) {
            reject(error);
        }
    });
};
