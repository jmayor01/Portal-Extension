<?php session_start();
if(isset($_POST['login'])){ $_SESSION['user']=$_POST['username']; header("Location: ../dashboard/index.php"); }
?>
<link rel="stylesheet" href="../assets/style.css">
<header><h2>Login</h2></header>
<div class="container">
<div class="card">
<form method="POST">
<input name="username" placeholder="Username"><br><br>
<input name="password" placeholder="Password"><br><br>
<button class="btn" name="login">Login</button>
</form>
</div>
</div>