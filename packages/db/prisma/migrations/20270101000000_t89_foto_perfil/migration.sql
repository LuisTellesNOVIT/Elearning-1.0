-- T-89 · Foto de perfil (#465; P-185 #464). Campo opcional del usuario con la clave del archivo en el
-- almacenamiento privado (empresas/<id>/usuarios/<id>/foto-<uuid>.jpg); las respuestas entregan una
-- URL firmada de 15 minutos. Sin foto se muestran las iniciales. La RLS de usuario ya la cubre.

-- AlterTable
ALTER TABLE "usuario" ADD COLUMN     "foto_url" TEXT;
