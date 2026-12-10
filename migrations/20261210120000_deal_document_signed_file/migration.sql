-- Signed offer / closing statement PDF attached to a deal document (Keystone file field `signedFile`, storage agreement_files).
ALTER TABLE "DealDocument" ADD COLUMN "signedFile_filesize" INTEGER,
ADD COLUMN "signedFile_filename" TEXT;
