<?php session_start(); if(!isset($_SESSION['user'])) header("Location: ../auth/login.php"); ?>
<link rel="stylesheet" href="../assets/style.css">
<header><h2>Dashboard</h2><nav><a href="../auth/logout.php">Logout</a></nav></header>
<div class="container">
<div class="card-grid">
<div class="card"><h3>Authentication & Session</h3><a class="btn" href="../modules/auth-session/index.php">Open</a></div>
<div class="card"><h3>Access Control</h3><a class="btn" href="../modules/access-control/index.php">Open</a></div>
<div class="card"><h3>Input Validation</h3><a class="btn" href="../modules/input-validation/index.php">Open</a></div>
<div class="card"><h3>Business Logic</h3><a class="btn" href="../modules/business-logic/index.php">Open</a></div>
</div>
</div>