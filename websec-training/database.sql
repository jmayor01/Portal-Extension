CREATE DATABASE websec_training;
USE websec_training;
CREATE TABLE users (id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(50), password VARCHAR(255), role VARCHAR(20));
INSERT INTO users VALUES (1,'user1','password123','user');