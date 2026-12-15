<?php
declare(strict_types=1);
// Install outside www. No secrets and no execution of code from GitHub.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
const REPO = 'asl378358-netizen/secretum_lp';
const SITES = ['reg-retail' => 'secretum.top', 'reg-pro' => 'pro.secretum.top'];
const WORKFLOW_ID = 455322719;
const REPOSITORY_ID = 1466786520;
// Anchor each initial inventory to the original REG.RU rollout.
const BASE_HASH = [
    'reg-retail' => '46e839393a3d38536b376d4b4027095e9a3a1bb30371f479b9b6d15efe00efd6',
    'reg-pro' => '470c9a16bd1a778707c2b9920a443fde598d2f06b31356df4fb07f231b8ecd31'
];
const HTML = 'index.html';
const EXTENSIONS = 'html css js mjs json svg png jpg jpeg gif webp avif ico mp4 webm vtt txt woff woff2 ttf otf pdf xml mp3';
if (!chdir(__DIR__)) exit(1);
ini_set('display_errors', '0');
ini_set('log_errors', '1');
ini_set('error_log', __DIR__ . '/php-error.log');
date_default_timezone_set('UTC');
umask(0022);
function guard($yes, string $message): void {
    if (!$yes) throw new RuntimeException($message);
}
function directory(string $f, int $mode=0700): void {
    guard(!is_link($f), "directory symlink $f");
    guard(is_dir($f) || mkdir($f, $mode, true), "cannot make $f");
}
function atomic(string $name, string $body): void {
    $tmp=$name.'.next';
    guard(file_put_contents($tmp, $body)===strlen($body), "write $name");
    guard(rename($tmp,$name), "replace $name");
}
function jsonText($data): string {
    return json_encode($data,JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT)."\n";
}
function readJson(string $f) {
    return json_decode(file_get_contents($f), true, 100, JSON_THROW_ON_ERROR);
}
function logLine(string $line): void {
    $name='publish.log';
    if (is_file($name) && filesize($name)>200000) rename($name,'previous.log');
    file_put_contents($name,gmdate('c').' '.$line."\n",FILE_APPEND);
}
function fetch(string $url, int $limit, ?string $dest=null): string {
    $fp=$dest===null ? null : fopen($dest,'wb');
    $data=''; $n=0;
    $c=curl_init($url);
    curl_setopt_array($c,[
        CURLOPT_FOLLOWLOCATION=>false, CURLOPT_SSL_VERIFYPEER=>true, CURLOPT_SSL_VERIFYHOST=>2,
        CURLOPT_USERAGENT=>'Secretum-static-publisher/1.0', CURLOPT_CONNECTTIMEOUT=>9,
        CURLOPT_TIMEOUT=>65, CURLOPT_ENCODING=>'identity', CURLOPT_MAXFILESIZE=>$limit,
        CURLOPT_HTTPHEADER=>['Cache-Control: no-cache','Accept: */*'],
        CURLOPT_WRITEFUNCTION=>static function($ch,$buf) use (&$data,&$n,$fp,$limit) {
            $n+=strlen($buf);
            if ($n>$limit) return 0;
            if ($fp!==null) return fwrite($fp,$buf);
            $data.=$buf;
            return strlen($buf);
        }
    ]);
    $ok=curl_exec($c); $code=curl_getinfo($c,CURLINFO_RESPONSE_CODE); $why=curl_error($c);
    if ($fp!==null) fclose($fp);
    guard($ok && $code===200, parse_url($url, PHP_URL_HOST)." HTTP $code $why");
    return $data;
}
function heads(): array {
    $refs=fetch('https://github.com/'.REPO.'.git/info/refs?service=git-upload-pack',2000000);
    $found=[];
    foreach (SITES as $branch=>$domain) {
        if(preg_match('~([0-9a-f]{40}) refs/heads/'.preg_quote($branch,'~').'(?=[\x00\r\n]|$)~',$refs,$m)) $found[$branch]=$m[1];
    }
    guard(count($found)>0,'no publishing branches');
    return $found;
}
function verified(string $branch,string $sha): ?int {
    $payload=fetch('https://api.github.com/repos/'.REPO.'/actions/runs?event=push&head_sha='.$sha.'&branch='.$branch.'&per_page=10',1500000);
    $doc=json_decode($payload,true,100,JSON_THROW_ON_ERROR);
    foreach ($doc['workflow_runs'] as $run) {
        if ($run['workflow_id']!==WORKFLOW_ID || $run['path']!=='.github/workflows/reg-ru.yml'
            || $run['repository']['id']!==REPOSITORY_ID || $run['head_repository']['id']!==REPOSITORY_ID
            || $run['event']!=='push' || $run['head_sha']!==$sha || $run['head_branch']!==$branch) continue;
        if ($run['status']!=='completed' || $run['conclusion']!=='success') return null;
        return (int)$run['id'];
    }
    return null;
}
function validatePath(string $file): void {
    guard(strlen($file)<230 && (bool)preg_match('~\A[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(?:/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)*\z~D',$file), 'invalid path');
    guard(!preg_match('~\.(?:php[0-9]*|phtml|phar|pht|cgi|fcgi|shtml|pl|py|sh|htaccess|htpasswd|user\.ini)(?:\.|/|$)~i',$file),'forbidden extension');
    guard(in_array(strtolower(pathinfo($file,PATHINFO_EXTENSION)),explode(' ',EXTENSIONS),true),'nonstatic path');
}
function manifest(string $text,string $branch): array {
    $rows=[];
    foreach(explode("\n",rtrim($text,"\r\n")) as $row) {
        guard((bool)preg_match('~^([a-f0-9]{64})  (.+)$~D',rtrim($row,"\r"),$parts),'invalid manifest line');
        $file=$parts[2];
        if($branch==='reg-pro') {
            if(!str_starts_with($file,'public/')) continue;
            $file=substr($file,7);
        }
        validatePath($file);
        guard(!isset($rows[$file]),'duplicate path');
        $rows[$file]=$parts[1];
    }
    guard(isset($rows[HTML]) && count($rows)<=3000,'missing index or excessive manifest');
    if($branch==='reg-pro') {
        guard(isset($rows['model.html'],$rows['studio/ui.js'],$rows['studio/wood/catalog.json']),'invalid PRO site');
    } else {
        guard(isset($rows['assets/secretum-v10/client.js']) && !isset($rows['model.html']),'invalid retail site');
    }
    return $rows;
}
function safeTarget(string $root,string $rel): string {
    validatePath($rel); $f=$root;
    foreach(explode('/',$rel) as $part) {
        $f.='/'.$part;
        guard(!is_link($f),'symlink in '.$rel);
    }
    guard(!file_exists($f) || is_file($f),'target is not a file');
    return $f;
}
function matches(string $name,string $hash): bool {
    return is_file($name) && hash_file('sha256',$name)===$hash;
}
function recover(string $private,string $site): void {
    if(!is_file($private.'/pending.json')) return;
    $pending=readJson($private.'/pending.json');
    $live=is_file($private.'/current.json')?readJson($private.'/current.json'):null;
    $sha=$pending['sha'];
    guard((bool)preg_match('~^[0-9a-f]{40}$~D',$sha),'bad journal');
    if(($live['sha']??'')!==$sha) {
        $bak=$private.'/history/'.$sha;
        foreach(array_reverse($pending['paths']) as $path) {
            $target=safeTarget($site,$path);
            if(is_file($bak.'/'.$path)) {
                if(is_file($target)) guard(matches($target,$pending['next'][$path]??'') || matches($target,$pending['prev'][$path]??''),'unexpected live change during recovery');
                guard(rename($bak.'/'.$path,$target),'restore failed');
            } elseif(!isset($pending['prev'][$path]) && is_file($target)) {
                guard(matches($target,$pending['next'][$path]),'unexpected new file');
                directory(dirname($bak.'/incomplete/'.$path));
                guard(rename($target,$bak.'/incomplete/'.$path),'isolate failed');
            }
        }
        logLine("Recovered prior version for $sha");
    }
    guard(unlink($private.'/pending.json'),'clear journal');
}
function deploy(string $branch,string $domain,string $sha): string {
    $private=__DIR__.'/'.$branch;
    $site=dirname(__DIR__).'/www/'.$domain;
    directory($private);
    guard(is_dir($site) && !is_link($site) && !is_link(dirname($site)),'missing or linked site');
    guard(is_file($site.'/.htaccess') && file_get_contents($site.'/healthz')==='ok','host files missing');
    recover($private,$site);
    $last=$private.'/current.json';
    $state=is_file($last)?readJson($last):null;
    if(($state['sha']??'')===$sha) return "live $sha";
    $run=verified($branch,$sha);
    if($run===null) return "waiting for green action $sha";
    $source='https://raw.githubusercontent.com/'.REPO.'/'.$sha.'/';
    $initial=__DIR__.'/'.$branch.'.sums';
    if ($state===null) guard(matches($initial,BASE_HASH[$branch]),'invalid baseline');
    $prev=$state['files']??manifest(file_get_contents($initial),$branch);
    $next=manifest(fetch($source.'SHA256SUMS',1500000),$branch);
    $stage=$private.'/stage';
    $history=$private.'/history/'.$sha;
    $paths=[]; $removed=[];
    foreach ($prev as $rel=>$old) {
        $target=safeTarget($site,$rel);
        guard(matches($target,$old),'live file differs from previous release: '.$rel);
        if(!isset($next[$rel])) $removed[]=$rel;
    }
    foreach ($next as $rel=>$digest) {
        $target=safeTarget($site,$rel);
        if(!isset($prev[$rel])) guard(!file_exists($target),'refusing to overwrite unmanaged file: '.$rel);
        if($rel===HTML || ($prev[$rel]??null)===$digest) continue;
        $paths[]=$rel;
    }
    // Always transfer the entry point even for a release with identical content.
    $paths[]=HTML;
    $total=0;
    foreach ($paths as $rel) {
        $tmp=$stage.'/'.$rel;
        directory(dirname($tmp));
        if($rel===HTML || !matches($tmp,$next[$rel])) {
            fetch($source.'public/'.$rel,99999999,$tmp);
            guard(matches($tmp,$next[$rel]),'checksum mismatch: '.$rel);
        }
        $total+=filesize($tmp);
        guard($total<550000000,'unexpected release size');
        guard(chmod($tmp,0644),'asset mode');
    }
    guard((heads()[$branch]??null)===$sha,'branch advanced during publication');
    $all=array_merge($paths,$removed);
    foreach($all as $rel) {
        $dst=safeTarget($site,$rel);
        if(isset($prev[$rel])) {
            guard(matches($dst,$prev[$rel]),'concurrent edit');
            directory(dirname($history.'/'.$rel));
            guard(copy($dst,$history.'/'.$rel) && matches($history.'/'.$rel,$prev[$rel]),'backup failed');
        } else guard(!file_exists($dst),'concurrent addition');
    }
    $journal=$private.'/pending.json';
    atomic($journal,jsonText(['paths'=>$all,'sha'=>$sha,'prev'=>$prev,'next'=>$next]));
    try {
        foreach($paths as $rel) {
            $dst=safeTarget($site,$rel);
            directory(dirname($dst),0755);
            guard(rename($stage.'/'.$rel,$dst),'activate '.$rel);
        }
        foreach($removed as $rel) {
            $dst=safeTarget($site,$rel);
            guard(matches($dst,$prev[$rel]),'unexpected retirement');
            guard(rename($dst,$history.'/'.$rel),'retire obsolete managed file');
        }
        foreach($next as $rel=>$expected) guard(matches(safeTarget($site,$rel),$expected),'post-check '.$rel);
        $receipt=['sha'=>$sha,'branch'=>$branch,'domain'=>$domain,'run'=>$run,'published'=>gmdate('c'),'transferred'=>count($paths),'retired'=>count($removed),'files'=>$next];
        atomic($last,jsonText($receipt));
        guard(unlink($journal),'clear journal after release');
    } catch (Throwable $err) {
        recover($private,$site);
        throw $err;
    }
    $msg="published $sha run=$run checked=".count($next)." fetched=".count($paths)." retired=".count($removed);
    logLine($domain.' '.$msg);
    return $msg;
}
function tick(): void {
    if(is_file(__DIR__.'/PAUSE')) return;
    $lock=fopen('publish.lock','c');
    if(!$lock || !flock($lock,LOCK_EX|LOCK_NB)) return;
    $status=['checked'=>gmdate('c')];
    $fail=false;
    try {
        foreach(SITES as $branch=>$domain) {
            $private=__DIR__.'/'.$branch;
            if(is_file($private.'/pending.json')) recover($private,dirname(__DIR__).'/www/'.$domain);
        }
        $tips=heads();
        foreach(SITES as $branch=>$domain) {
            if(is_file(__DIR__.'/'.$branch.'.pause')) { $status[$branch]='paused'; continue; }
            try {
                guard(isset($tips[$branch]),'branch absent');
                $status[$branch]=deploy($branch,$domain,$tips[$branch]);
            } catch(Throwable $ex) {
                $status[$branch]='hold: '.$ex->getMessage();$fail=true;
                logLine($branch.' '.$status[$branch]);
            }
        }
    } catch(Throwable $ex) {
        $status['error']=$ex->getMessage();$fail=true;
        logLine('error '.$status['error']);
    }
    atomic('status.json',jsonText($status));
    flock($lock,LOCK_UN);
    fclose($lock);
    if($fail) exit(1);
}
if(!defined('SECRETUM_PUBLISH_TEST')) tick();
