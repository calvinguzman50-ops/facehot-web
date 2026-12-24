CREATE TABLE `facehot_comments` (
	`id` varchar(64) NOT NULL,
	`postId` varchar(64) NOT NULL,
	`authorKey` varchar(64) NOT NULL,
	`authorName` varchar(120) NOT NULL,
	`text` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `facehot_comments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `facehot_post_likes` (
	`postId` varchar(64) NOT NULL,
	`authorKey` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `facehot_post_likes_post_author_unique` UNIQUE(`postId`,`authorKey`)
);
--> statement-breakpoint
CREATE TABLE `facehot_posts` (
	`id` varchar(64) NOT NULL,
	`authorKey` varchar(64) NOT NULL,
	`authorName` varchar(120) NOT NULL,
	`text` text NOT NULL,
	`mediaType` enum('image','video'),
	`mediaUrl` mediumtext,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `facehot_posts_id` PRIMARY KEY(`id`)
);
