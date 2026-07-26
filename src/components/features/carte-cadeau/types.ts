export interface MassageOption {
  title: string;
  unitPrice: number;
  massagePriceId: string;
  description: string;
}

export interface CarteCadeauFormData {
  recipientFirstName: string;
  recipientName: string;
  message: string;
  quantity: number;
}

export interface CarteCadeauOrder {
  massage: MassageOption;
  formData: CarteCadeauFormData;
}
