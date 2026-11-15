export type TUploadRequestFile = {
  fileName: string;
  contentType: string;
  size: number;
};

export type TConfirmUploadFile = {
  key: string;
  fileName?: string;
};
