CREATE TABLE `facehot_guest_profiles` (
	`accessToken` varchar(128) NOT NULL,
	`profileName` varchar(120) NOT NULL,
	`avatarUrl` mediumtext,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `facehot_guest_profiles_accessToken` PRIMARY KEY(`accessToken`)
);
