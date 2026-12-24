ALTER TABLE `facehot_guest_profiles` ADD `location` varchar(120);--> statement-breakpoint
ALTER TABLE `facehot_guest_profiles` ADD `countryCode` varchar(2);--> statement-breakpoint
ALTER TABLE `facehot_post_views` ADD `viewerLocation` varchar(160);--> statement-breakpoint
ALTER TABLE `facehot_posts` ADD `playCount` int DEFAULT 0 NOT NULL;