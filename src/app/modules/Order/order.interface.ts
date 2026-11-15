export type TShippingAddress = {
  shippingStreet: string;
  shippingCity: string;
  shippingCountry: string;
  shippingPostalCode: string;
  contactNumber: string;
};

export type TBillingAddress = {
  billingStreet: string;
  billingCity: string;
  billingCountry: string;
  billingPostalCode: string;
};

export type TCreateOrderInput = TShippingAddress &
  Partial<TBillingAddress> & {
    billingSameAsShipping?: boolean;
  };
