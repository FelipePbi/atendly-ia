-- Imagem da profissional no lugar da ilustracao do cartao (D-261): PNG pequeno,
-- com fundo transparente. Fica na mesma linha do visual, ja isolada por negocio.
ALTER TABLE "LoyaltyAppearance" ADD COLUMN "art" BYTEA;
-- Foto que ela escolhe para o convite (D-262): JPEG pequeno, como a capa.
ALTER TABLE "LoyaltyAppearance" ADD COLUMN "invitePhoto" BYTEA;
