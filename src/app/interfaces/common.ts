export type IFile = {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  destination: string;
  filename: string;
  path: string;
  size: number;
};

export type IUploadFile = {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  destination: string;
  filename: string;
  path: string;
  size: number;
};

export interface IFileS3 {
  path: string;
  filename: string;
  mimetype: string;
}

export interface IS3UploadResponse {
  bucket: string;
  key: string;
  location: string;
}
