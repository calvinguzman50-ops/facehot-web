CREATE TABLE `facehot_messages` (
	`id` varchar(64) NOT NULL,
	`senderOpenId` varchar(64) NOT NULL,
	`recipientOpenId` varchar(64) NOT NULL,
	`text` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`readAt` timestamp,
	CONSTRAINT `facehot_messages_id` PRIMARY KEY(`id`)
);
