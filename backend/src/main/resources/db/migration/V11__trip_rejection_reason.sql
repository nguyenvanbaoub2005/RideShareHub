-- ADD-06: Store driver trip assignment rejection reason (Figma DR-05)

ALTER TABLE trips
    ADD COLUMN rejection_reason VARCHAR(500) NULL;
