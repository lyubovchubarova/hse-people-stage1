CREATE TABLE `people_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`target` text NOT NULL,
	`timestamp` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `people_members` (
	`id` text PRIMARY KEY NOT NULL,
	`subject` text,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`department` text NOT NULL,
	`title` text NOT NULL,
	`city` text NOT NULL,
	`status` text NOT NULL,
	`manager_id` text,
	`start_date` text,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`invitation_hash` text,
	`invitation_expires` integer,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `people_members_subject_unique` ON `people_members` (`subject`);--> statement-breakpoint
CREATE UNIQUE INDEX `people_members_email_unique` ON `people_members` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `people_members_invitation_hash_unique` ON `people_members` (`invitation_hash`);--> statement-breakpoint
CREATE TABLE `people_records` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`owner_id` text NOT NULL,
	`department` text NOT NULL,
	`version` integer NOT NULL,
	`data` text NOT NULL
);
