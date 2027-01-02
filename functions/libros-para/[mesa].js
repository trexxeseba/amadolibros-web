import { onMesa } from '../libros-por-encargo.js';

export const onRequest = ctx => onMesa(ctx, String(ctx.params?.mesa || ''));
