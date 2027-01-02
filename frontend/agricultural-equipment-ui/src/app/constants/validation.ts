export const PHONE_PATTERN = /^(?=(?:\D*\d){7,15}\D*$)[+]?[\d\s\-()]{7,20}$/;
export const PHONE_VALIDATION_MESSAGE =
  'Phone number must contain 7-15 digits (max 20 characters) and may include +, spaces, dashes, or parentheses.';

export const PASSWORD_POLICY_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,100}$/;
export const PASSWORD_POLICY_MESSAGE =
  'Password must be 8-100 characters and include at least one uppercase letter, one lowercase letter, and one digit.';
