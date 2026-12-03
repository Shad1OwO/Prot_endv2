import type { ApiErrorBody, Paginated, UserDTO } from "@tourism/shared";
import type { UserRow } from "@tourism/db";

export function apiError(error: string, message: string, details?: unknown): ApiErrorBody {
  return details === undefined ? { error, message } : { error, message, details };
}

export function paginated<T>(items: T[], page: number, limit: number, total: number): Paginated<T> {
  return { items, page, limit, total, hasMore: page * limit < total };
}

export function toUserDTO(row: Pick<UserRow, "id" | "email" | "name" | "avatarUrl" | "role" | "isBanned" | "createdAt">): UserDTO {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatarUrl,
    role: row.role,
    isBanned: row.isBanned,
    createdAt: row.createdAt.toISOString(),
  };
}

export function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

/** Postgres unique-violation detection without depending on the driver's error class. */
export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: unknown }).code === "23505";
}
