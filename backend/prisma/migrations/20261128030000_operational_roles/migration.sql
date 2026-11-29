-- Rename rather than replace accounts: cards, sessions and historical references stay intact.
ALTER TYPE "Role" RENAME VALUE 'USER' TO 'TECHNICIAN';
ALTER TYPE "Role" ADD VALUE 'SUPERVISOR';
ALTER TYPE "Role" ADD VALUE 'MANAGER';
