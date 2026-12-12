// Field-level issue in the shape the client maps onto form fields.
export interface TErrorSource {
  path: string;
  message: string;
}

// What an errorHelper returns to globalErrorHandler for one kind of error.
export interface TSimplifiedError {
  statusCode: number;
  message: string;
  errorMessages?: TErrorSource[];
}
