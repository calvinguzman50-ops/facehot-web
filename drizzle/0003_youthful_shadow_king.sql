CREATE TABLE `facehot_post_views` (
	`postId` varchar(64) NOT NULL,
	`viewerKey` varchar(128) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `facehot_post_views_post_viewer_unique` UNIQUE(`postId`,`viewerKey`)
);
--> statement-breakpoint
ALTER TABLE `facehot_posts` ADD `viewCount` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `profileName` varchar(120);--> statement-breakpoint
ALTER TABLE `users` ADD `avatarUrl` mediumtext;