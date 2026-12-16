import 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string;
    adminId: string;
    /** An admin with no shop runs the platform. */
    isOwner: boolean;
    /** The shop a staff request works on: their own, or the one the owner picked. Empty if none. */
    shopId: string;
  }
}
