import { AccountRole } from "../../../generated/prisma/enums";

export interface JwtPayload {
  sub: string;
  accountId: string;
  role: AccountRole;
}

export interface AuthenticatedRequest {
  headers: {
    authorization?: string;
  };
  user?: {
    userId: string;
    accountId: string;
    role: AccountRole;
  };
}
