<?php session_start(); if(!isset($_SESSION['ok'])) header("Location: login.php"); ?>
Logged in (vulnerable app)