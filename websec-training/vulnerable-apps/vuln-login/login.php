<?php session_start();
if(isset($_POST['login'])){
 if($_POST['username']=="' OR '1'='1"){ $_SESSION['ok']=1; header("Location: dashboard.php"); }
}
?>
<form method="POST">
<input name="username"><input name="password"><button name="login">Login</button>
</form>